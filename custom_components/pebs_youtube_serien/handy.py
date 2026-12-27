"""Wiedergabe in der YouTube-App auf Handy und Tablet mitschreiben.

Quelle ist der Sensor „Media session“ der Home-Assistant-App: Titel, Länge, Zustand und Stelle je App. Von selbst meldet
er nur gelegentlich; während eine Folge läuft, fordert ``command_update_sensors`` deshalb jede Minute frische Werte an.

Gespeichert werden nur gemessene Stellen, nichts Geschätztes: Reißt die Verbindung im Auto ab, geht es höchstens etwas zu
früh weiter, nie zu spät. Nach einem Neustart zeigt Home Assistant den alten Wert wieder an – als Messung zählt daher nur
eine Stelle, die sich geändert hat.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from homeassistant.core import callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_track_state_change_event
from homeassistant.util import dt as dt_util, slugify

from . import logik

if TYPE_CHECKING:
    from .kern import SerienKern

APP = "com.google.android.youtube"
ANFORDERN_SEKUNDEN = 60  # so oft, während eine Folge läuft
STILL_SEKUNDEN = 600  # antwortet das Handy so lange nicht, nur noch so oft wie nach einer Pause
PAUSE_SEKUNDEN = 300  # so oft nach einer Pause …
PAUSE_HOECHSTENS = 3600  # … und so lange: Danach genügt der normale Takt der App
SUCHEN_SEKUNDEN = (15, 45, 120)  # nach „Auf diesem Gerät“: So bald nachsehen, ob die Folge läuft
ERWARTET_SEKUNDEN = 600
LUECKE_SEKUNDEN = 180  # so alt darf die letzte Messung sein, um daraus „bis zum Ende gelaufen“ zu schließen


def _zahl(wert: Any) -> float | None:
    try:
        return float(wert)
    except (TypeError, ValueError):  # die App schickt fehlende Werte als Text „null“
        return None


class Handys:
    def __init__(self, kern: SerienKern) -> None:
        self._kern = kern
        self._hass = kern.hass
        self._ab: Any = None
        self._geraete: dict[str, dict[str, Any]] = {}  # je Sensor, nur im Arbeitsspeicher
        self._erwartet: tuple[str, str, float] | None = None  # Folge, die gerade mit „Auf diesem Gerät“ geöffnet wurde
        self._suchen: list[float] = []

    # ------------------------------------------------------------ Auswahl

    @property
    def gewaehlt(self) -> list[str]:
        return self._kern.daten["handys"]

    def _name(self, entity_id: str) -> str:
        s = self._hass.states.get(entity_id)
        name = str((s.name if s else "") or entity_id)
        return name.removesuffix(" Media session").removesuffix(" Media Session")

    def auswahl(self) -> list[dict[str, Any]]:
        """Geräte mit eingeschaltetem Sensor – und die gewählten, auch wenn er inzwischen fehlt."""
        ids = {e.entity_id for e in er.async_get(self._hass).entities.values()
               if e.domain == "sensor" and e.platform == "mobile_app" and not e.disabled_by
               and str(e.unique_id).endswith("_media_session")}
        return sorted(({"id": i, "name": self._name(i), "da": i in ids} for i in ids | set(self.gewaehlt)),
                      key=lambda x: x["name"])

    def einstellen(self, ids: list[str]) -> None:
        self._kern.daten["handys"] = ids
        self.beobachten()

    @callback
    def beobachten(self) -> None:
        self.beenden()
        self._geraete = {i: {"roh": self._lesen(i)[1], "sitzung": None, "gemessen": 0.0, "gefragt": 0.0, "spielt": False}
                         for i in self.gewaehlt}
        if self.gewaehlt:
            self._ab = async_track_state_change_event(self._hass, list(self.gewaehlt), self._geaendert)

    def beenden(self) -> None:
        if self._ab:
            self._ab()
            self._ab = None

    # ------------------------------------------------------------ Mitschreiben

    def _lesen(self, entity_id: str) -> tuple[logik.TvStand | None, tuple[float, str] | None]:
        """Stand der YouTube-App und die Messung im Rohzustand, um neue von alten zu unterscheiden."""
        s = self._hass.states.get(entity_id)
        a = s.attributes if s else {}
        stelle = _zahl(a.get(f"playback_position_{APP}"))
        if stelle is None or stelle < 0:
            return None, None
        zustand = {"Playing": "playing", "Buffering": "buffering", "Paused": "paused"}.get(
            str(a.get(f"playback_state_{APP}")), "idle")
        titel = str(a.get(f"title_{APP}") or "")
        return logik.TvStand(zustand=zustand, titel="" if titel == "null" else titel, stelle=stelle / 1000, app="YouTube",
                             dauer=max(0.0, _zahl(a.get(f"duration_{APP}")) or 0.0) / 1000), (stelle, titel)

    @callback
    def _geaendert(self, ereignis: Any) -> None:
        entity_id, alt = ereignis.data["entity_id"], ereignis.data.get("old_state")
        if (alt is None or alt.attributes.get("restored")) and entity_id in self._geraete:
            self._geraete[entity_id]["roh"] = self._lesen(entity_id)[1]  # Start von Home Assistant: der alte Wert
            return
        self.pruefen(entity_id)

    @callback
    def pruefen(self, entity_id: str) -> None:
        g = self._geraete.get(entity_id)
        if g is None:
            return
        jetzt = dt_util.utcnow().timestamp()
        stand, roh = self._lesen(entity_id)
        if stand is None or stand.zustand == "idle":
            self._ende(g, jetzt)
            return
        if roh == g["roh"] and g["spielt"] == stand.laeuft:
            return  # keine neue Messung, z. B. nach einem Neustart wieder eingesetzt
        neu = roh != g["roh"]
        g["roh"] = roh
        if not neu and not g["sitzung"]:
            return
        s = g["sitzung"]
        if s and logik.norm(stand.titel) != s.titel:
            self._ende(g, jetzt)
            s = None
        if s is None:
            s = g["sitzung"] = self._erkennen(stand, jetzt)
        g["spielt"], g["gemessen"] = stand.laeuft, jetzt
        if s is None:
            return
        tv = self._kern._sitzung
        if tv and tv.folge == s.folge:
            return  # dieselbe Folge läuft am Fernseher – der gilt
        if s.melden(stand, jetzt):
            self._sichern(s, int(s.stelle))
        else:
            self._kern._speichern()

    def _sichern(self, s: logik.Sitzung, stelle: int) -> None:
        self._kern._stand_setzen(s.serie, s.folge, stelle=0 if s.fertig else stelle, geschaetzt=False,
                                 **({"gesehen": True} if s.fertig else {}))
        self._kern._speichern(bald=True)

    def _ende(self, g: dict[str, Any], jetzt: float) -> None:
        """Folge gewechselt oder App beendet. Lief sie seit der letzten Messung bis zum Schluss, gilt sie als gesehen."""
        s, vergangen = g["sitzung"], jetzt - g["gemessen"]
        if s and g["spielt"] and not s.fertig and not s.ziel and vergangen <= LUECKE_SEKUNDEN \
                and s.stelle + vergangen >= logik.fertig_ab(s.dauer):
            s.fertig = True
            self._sichern(s, 0)
        elif s:
            self._kern._speichern(bald=True)
        g.update(sitzung=None, spielt=False)

    def _erkennen(self, stand: logik.TvStand, jetzt: float) -> logik.Sitzung | None:
        treffer = None
        if self._erwartet and jetzt - self._erwartet[2] <= ERWARTET_SEKUNDEN:
            sid, fid, _ = self._erwartet
            f = self._kern._folge(sid, fid)  # selbst geöffnet: Die Länge genügt, der Titel kann übersetzt sein
            probe = logik.Sitzung(sid, fid, f["dauer"]) if f else None
            if f and probe and logik.passt(f, stand, gestartet=True) and not self._kern._andere_folge(probe, stand):
                treffer = sid, f
        treffer = treffer or self._kern._folge_suchen(stand)
        if treffer is None:
            return None
        sid, f = treffer
        alt = (self._kern._quelle(sid).get("stand") or {}).get(f["id"]) or {}
        if alt.get("gesehen") and stand.stelle is not None and stand.stelle >= logik.fertig_ab(f["dauer"]):
            return None  # schon abgehakt und steht noch im Abspann
        return logik.Sitzung(sid, f["id"], f["dauer"], beginn=jetzt, ziel=float(alt.get("stelle") or 0))

    def vergessen(self, folge_id: str) -> None:
        """Von Hand geändert: Die laufende Wiedergabe überschreibt es nicht mehr."""
        for g in self._geraete.values():
            if g["sitzung"] and g["sitzung"].folge == folge_id:
                g["sitzung"].fertig = True

    # ------------------------------------------------------------ Frische Werte anfordern

    def geoeffnet(self, serie: str, folge: str) -> None:
        """„Auf diesem Gerät“ wurde angetippt: bald nachsehen, statt auf den Takt der App zu warten."""
        jetzt = dt_util.utcnow().timestamp()
        self._erwartet = (serie, folge, jetzt) if serie and folge else None
        self._suchen = [jetzt + s for s in SUCHEN_SEKUNDEN] if self.gewaehlt else []

    async def takt(self) -> None:
        jetzt = dt_util.utcnow().timestamp()
        suchen = bool(self._suchen and self._suchen[0] <= jetzt)
        if suchen:
            self._suchen = [z for z in self._suchen if z > jetzt]
        for entity_id, g in list(self._geraete.items()):
            s = g["sitzung"]
            still = jetzt - g["gemessen"]
            abstand = ANFORDERN_SEKUNDEN if g["spielt"] and still < STILL_SEKUNDEN else PAUSE_SEKUNDEN
            if suchen or (s and still <= PAUSE_HOECHSTENS and jetzt - max(g["gefragt"], g["gemessen"]) >= abstand):
                g["gefragt"] = jetzt
                await self._anfordern(entity_id)

    async def _anfordern(self, entity_id: str) -> None:
        eintrag = er.async_get(self._hass).async_get(entity_id)
        entry = self._hass.config_entries.async_get_entry(eintrag.config_entry_id) if eintrag else None
        dienst = f"mobile_app_{slugify(str(entry.data.get('device_name') or ''))}" if entry else ""
        if not dienst or not self._hass.services.has_service("notify", dienst):
            return
        try:
            await self._hass.services.async_call("notify", dienst, {"message": "command_update_sensors"}, blocking=True)
        except HomeAssistantError:
            return  # Handy nicht erreichbar: nächster Versuch beim nächsten Takt

    # ------------------------------------------------------------ Ansicht

    @property
    def ansicht(self) -> list[dict[str, Any]]:
        """Was gerade auf Handy oder Tablet läuft bzw. vor Kurzem angehalten wurde."""
        jetzt = dt_util.utcnow().timestamp()
        aus = []
        for entity_id, g in self._geraete.items():
            s = g["sitzung"]
            if not s or s.fertig or jetzt - g["gemessen"] > PAUSE_HOECHSTENS:
                continue
            f = self._kern._folge(s.serie, s.folge)
            aus.append({"name": self._name(entity_id), "serie": s.serie, "folge": s.folge, "titel": f["titel"] if f else "",
                        "stelle": int(s.stelle), "dauer": int(s.dauer), "spielt": g["spielt"]})
        return aus
