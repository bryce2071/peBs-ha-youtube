"""Eigene Playlists bei YouTube ändern: zusammenführen, umbenennen, löschen, entrümpeln, aus der Sicherung neu anlegen.

Zusammenführen, mehrere löschen und Entrümpeln (gelöschte und private Videos herausnehmen) laufen als Auftrag im Hintergrund, denn das Tageskontingent reicht nur für rund 200 Änderungen. Gelöscht wird
eine Playlist erst, wenn alle ihre Videos nachweislich in der Zielplaylist stehen und ihr Inhalt gesichert ist.
"""

from __future__ import annotations

import asyncio
from collections import Counter
from collections.abc import Callable
from datetime import datetime, timedelta
import logging
import math
from typing import Any
import uuid
from zoneinfo import ZoneInfo

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import SPEICHER_AUFTRAEGE, SPEICHER_VERSION
from .quellen import QuellenFehler, YouTube

_LOGGER = logging.getLogger(__name__)

KOSTEN = 50  # Punkte je Änderung
AM_TAG = 9000  # von 10.000; der Rest bleibt fürs Lesen
SICHERUNGEN = 500  # mehr, als sich auf einmal löschen lassen
PAUSE = 0.3  # Sekunden zwischen zwei Änderungen
NACHSEHEN = 20  # Sekunden, bis YouTube Eingefügtes auch anzeigt
VORUEBERGEHEND = {"", "409", "500", "502", "503", "504", "SERVICE_UNAVAILABLE", "ABORTED", "backendError", "internalError",
                  "rateLimitExceeded", "userRateLimitExceeded", "RATE_LIMIT_EXCEEDED"}
NICHT_DA = {"videoNotFound", "404", "failedPrecondition", "invalidResourceType"}


class Aufraeumen:
    """``stand`` liefert die geladenen Playlists, ``geaendert`` rechnet sie nach einer Änderung neu durch."""

    def __init__(self, hass: HomeAssistant, youtube: Callable[[], YouTube], stand: Callable[[], dict[str, Any]],
                 geaendert: Callable[[], Any], melden: Callable[[], None]) -> None:
        self._youtube = youtube
        self._stand = stand
        self._geaendert = geaendert
        self._melden = melden
        self._store: Store[dict[str, Any]] = Store(hass, SPEICHER_VERSION, SPEICHER_AUFTRAEGE, private=True)
        self.daten: dict[str, Any] = {"auftraege": [], "sicherungen": [], "keine": []}
        self._sperre = asyncio.Lock()

    async def laden(self) -> None:
        self.daten.update(await self._store.async_load() or {})

    async def vergessen(self) -> None:
        self.daten = {"auftraege": [], "sicherungen": [], "keine": []}
        await self._store.async_remove()

    async def _sichern(self) -> None:
        await self._store.async_save(self.daten)
        self._melden()

    @property
    def arbeitet(self) -> bool:
        return self._sperre.locked()

    @property
    def ansicht(self) -> dict[str, Any]:
        return {"auftraege": [{**{k: a[k] for k in ("id", "art", "name", "quellen", "ziel", "stand", "fehler", "gesamt", "loeschen",
                                                     "weiter_ab")}, "offen": len(a["offen"])} for a in self.daten["auftraege"]],
                "sicherungen": [{"id": s["id"], "name": s["name"], "am": s["am"], "anzahl": len(s["videos"])}
                                for s in self.daten["sicherungen"]], "ausgeblendet": len(self.daten["keine"])}

    # ------------------------------------------------------------ Playlists

    def _playlist(self, kennung: Any) -> dict[str, Any]:
        for p in self._stand()["liste"]:
            if p["id"] == kennung:
                return p
        raise QuellenFehler("Diese Playlist gibt es nicht mehr. Bitte aktualisieren.")

    def geht(self, liste: str) -> list[str]:
        """Videos, die schon zum Entfernen vorgemerkt sind, als „Kennung#das wievielte Mal in der Playlist“."""
        return [f"{x['id']}#{x['nr']}" for a in self.daten["auftraege"] if a["art"] == "videos" and a["stand"] != "fertig"
                for x in a["offen"] if x["liste"] == liste]

    def _frei(self, ids: list[str]) -> None:
        for a in self.daten["auftraege"]:
            if a["stand"] != "fertig" and a["art"] not in ("raus", "videos") and {a["ziel"], *a["quellen"]} & set(ids):
                raise QuellenFehler("Eine dieser Playlists wird gerade schon zusammengeführt oder gelöscht.")

    @staticmethod
    def _name(name: Any) -> str:
        name = " ".join(str(name or "").split())
        if not name or len(name) > 150 or "<" in name or ">" in name:
            raise QuellenFehler("Bitte einen Namen mit höchstens 150 Zeichen eingeben, ohne < und >.")
        return name

    async def _vergleichen(self, ziel: str, quellen: list[str]) -> dict[str, Any]:
        """Frisch von YouTube: Was fehlt im Ziel, was ist schon da, was gibt es nicht mehr?"""
        youtube = self._youtube()
        drin = {v["id"] for v in await youtube.playlist_videos(ziel)}
        dazu: dict[str, dict[str, str]] = {}
        schon, verloren = set(), set()
        for q in quellen:
            for v in await youtube.playlist_videos(q):
                if v["id"] in drin:
                    schon.add(v["id"])
                elif not v["da"]:
                    verloren.add(v["id"])
                else:
                    dazu.setdefault(v["id"], {"id": v["id"], "titel": v["titel"]})
        return {"drin": drin, "dazu": list(dazu.values()), "schon": len(schon), "verloren": len(verloren)}

    def _wahl(self, d: dict[str, Any]) -> tuple[dict[str, Any], list[str], str]:
        ziel = self._playlist(d.get("ziel"))
        quellen = [self._playlist(q)["id"] for q in dict.fromkeys(d.get("quellen") or [])]
        if not quellen or ziel["id"] in quellen:
            raise QuellenFehler("Bitte mindestens zwei verschiedene Playlists auswählen.")
        self._frei([ziel["id"], *quellen])
        return ziel, quellen, self._name(d.get("name") or ziel["name"])

    async def ausfuehren(self, aktion: str, d: dict[str, Any]) -> dict[str, Any]:
        if aktion == "vorschau":
            ziel, quellen, name = self._wahl(d)
            v = await self._vergleichen(ziel["id"], quellen)
            punkte = KOSTEN * (len(v["dazu"]) + len(quellen) + (name != ziel["name"]))
            return {"dazu": v["dazu"], "schon": v["schon"], "verloren": v["verloren"], "tage": math.ceil(punkte / AM_TAG)}
        if aktion == "zusammenfuehren":
            ziel, quellen, name = self._wahl(d)
            await self._auftrag("zusammen", name, ziel=ziel["id"], quellen=quellen, loeschen=d.get("loeschen") is True)
        elif aktion == "umbenennen":
            p, name = self._playlist(d.get("playlist")), self._name(d.get("name"))
            await self._youtube().playlist_umbenennen(p["id"], name)
            p["name"] = name
            await self._geaendert()
        elif aktion == "loeschen":
            p = self._playlist(d.get("playlist"))
            self._frei([p["id"]])
            await self._loeschen(p["id"])
            await self._geaendert()
        elif aktion == "mehrere_loeschen":
            alle = [self._playlist(q) for q in dict.fromkeys(d.get("quellen") or [])]
            if not alle:
                raise QuellenFehler("Bitte mindestens eine Playlist auswählen.")
            self._frei([p["id"] for p in alle])
            await self._auftrag("loeschen", alle[0]["name"] if len(alle) == 1 else f"{len(alle)} Playlists",
                                quellen=[p["id"] for p in alle], offen=[{"id": p["id"], "titel": p["name"]} for p in alle])
        elif aktion == "entruempeln":  # ohne ``quellen``: alle Playlists
            if any(a["art"] == "raus" and a["stand"] != "fertig" for a in self.daten["auftraege"]):
                raise QuellenFehler("Nicht mehr verfügbare Videos werden gerade schon entfernt.")
            alle = [self._playlist(q) for q in dict.fromkeys(d["quellen"])] if d.get("quellen") else self._stand()["liste"]
            alle = [p for p in alle if any(not v["da"] for v in p.get("videos") or [])]
            if not alle:
                raise QuellenFehler("Hier gibt es keine nicht mehr verfügbaren Videos.")
            await self._auftrag("raus", alle[0]["name"] if len(alle) == 1 else f"{len(alle)} Playlists",
                                quellen=[p["id"] for p in alle], behalten=0,
                                offen=[{"id": v["id"], "liste": p["id"]} for p in alle for v in p["videos"] if not v["da"]])
        elif aktion == "videos_entfernen":
            p = self._playlist(d.get("playlist"))
            self._frei([p["id"]])
            wahl = set(d.get("videos") or [])
            if not wahl:
                raise QuellenFehler("Bitte mindestens ein Video auswählen.")
            offen, zahl = [], Counter()
            for v in p.get("videos") or []:
                if f"{v['id']}#{zahl[v['id']]}" in wahl:
                    offen.append({"id": v["id"], "nr": zahl[v["id"]], "liste": p["id"], "eintrag": ""})
                zahl[v["id"]] += 1
            if len(offen) != len(wahl) or wahl & set(self.geht(p["id"])):
                raise QuellenFehler("Die Playlist hat sich inzwischen geändert. Bitte noch einmal auswählen.")
            await self._auftrag("videos", p["name"], quellen=[p["id"]], offen=offen)
        elif aktion == "neu_anlegen":
            s = next((s for s in self.daten["sicherungen"] if s["id"] == d.get("sicherung")), None)
            if s is None:
                raise QuellenFehler("Diese Sicherung gibt es nicht mehr.")
            if any(a.get("sicherung") == s["id"] and a["stand"] != "fertig" for a in self.daten["auftraege"]):
                raise QuellenFehler("Diese Playlist wird gerade schon neu angelegt.")
            offen = list({v["id"]: {"id": v["id"], "titel": v["titel"]} for v in s["videos"] if v["da"]}.values())
            await self._auftrag("neu", s["name"], sicherung=s["id"], offen=offen)
        elif aktion == "abbrechen":  # auch: Fertiges ausblenden
            self.daten["auftraege"] = [a for a in self.daten["auftraege"] if a["id"] != d.get("auftrag")]
            await self._sichern()
        elif aktion == "nochmal":
            for a in self.daten["auftraege"]:
                if a["id"] == d.get("auftrag") and a["stand"] in ("fehler", "wartet"):
                    a.update(stand="laeuft", fehler="", weiter_ab="", versuche=0)
            await self._sichern()
        elif aktion == "nicht_doppelt":
            schluessel = "|".join(sorted(str(x) for x in d.get("quellen") or []))
            if schluessel and schluessel not in self.daten["keine"]:
                self.daten["keine"].append(schluessel)
                await self._sichern()
        elif aktion == "wieder_zeigen":
            self.daten["keine"] = []
            await self._sichern()
        else:
            raise QuellenFehler("Diese Aktion gibt es nicht.")
        return {}

    async def _auftrag(self, art: str, name: str, **mehr: Any) -> None:
        self.daten["auftraege"].append({
            "id": uuid.uuid4().hex[:8], "art": art, "name": name, "ziel": "", "quellen": [], "loeschen": False, "offen": [],
            "drin": [], "gesamt": len(mehr.get("offen") or []), "bereit": False, "stand": "laeuft", "fehler": "", "weiter_ab": "",
            "versuche": 0, **mehr})
        await self._sichern()

    async def _loeschen(self, kennung: str, videos: list[dict[str, Any]] | None = None) -> None:
        """Erst sichern und auf die Platte schreiben, dann löschen."""
        youtube = self._youtube()
        kopf = await youtube.playlist_kopf(kennung)
        if kopf is not None:
            if videos is None:
                videos = await youtube.playlist_videos(kennung)
            self.daten["sicherungen"] = [
                {"id": uuid.uuid4().hex[:8], "am": dt_util.utcnow().isoformat(timespec="seconds"), "playlist": kennung, **kopf,
                 "videos": videos}, *(s for s in self.daten["sicherungen"] if s["playlist"] != kennung)][:SICHERUNGEN]
            await self._sichern()
            await youtube.playlist_loeschen(kennung)
        stand = self._stand()
        stand["liste"] = [p for p in stand["liste"] if p["id"] != kennung]

    # ------------------------------------------------------------ Aufträge

    async def arbeiten(self) -> None:
        """Offene Aufträge nacheinander erledigen, bis alles fertig ist oder YouTube eine Pause verlangt."""
        if self._sperre.locked():
            return
        async with self._sperre:
            while a := self._naechster():
                try:
                    await self._einer(a)
                except QuellenFehler as err:
                    await self._fehler(a, err)
                except Exception:  # noqa: BLE001 – ein Programmfehler darf nicht in einer Endlosschleife landen
                    _LOGGER.exception("Playlists ändern: unerwarteter Fehler")
                    a.update(stand="fehler", fehler="Unerwarteter Fehler, Einzelheiten stehen im Protokoll.")
                    await self._sichern()

    def _naechster(self) -> dict[str, Any] | None:
        jetzt = dt_util.utcnow().isoformat()
        for a in self.daten["auftraege"]:
            if a["stand"] == "laeuft" or (a["stand"] == "wartet" and a["weiter_ab"] <= jetzt):
                return a
        return None

    def _gilt(self, a: dict[str, Any]) -> bool:
        return any(x is a for x in self.daten["auftraege"])  # sonst inzwischen abgebrochen

    async def _fehler(self, a: dict[str, Any], err: QuellenFehler) -> None:
        if not self._gilt(a):
            return
        jetzt = dt_util.utcnow()
        if err.grund == "quotaExceeded":
            # Das Kontingent beginnt um Mitternacht in Kalifornien neu
            dort = jetzt.astimezone(ZoneInfo("America/Los_Angeles"))
            neu = datetime.combine(dort.date() + timedelta(days=1), datetime.min.time(), dort.tzinfo) + timedelta(minutes=5)
            a.update(stand="wartet", fehler="Das Tageskontingent von YouTube ist aufgebraucht.",
                     weiter_ab=neu.astimezone(jetzt.tzinfo).isoformat())
        elif err.grund in VORUEBERGEHEND:
            a["versuche"] += 1
            if a["versuche"] <= 3:
                await asyncio.sleep(10 * a["versuche"])  # danach gleicht _einer neu mit YouTube ab
                return
            a.update(stand="wartet", fehler=str(err), weiter_ab=(jetzt + timedelta(minutes=30)).isoformat(), versuche=0)
        else:
            a.update(stand="fehler", fehler=str(err))
        await self._sichern()

    async def _einer(self, a: dict[str, Any]) -> None:
        a.update(stand="laeuft", fehler="", weiter_ab="")
        youtube = self._youtube()
        if a["art"] == "loeschen":
            await self._mehrere_loeschen(a)
            return
        if a["art"] == "raus":
            await self._entruempeln(a, youtube)
            return
        if a["art"] == "videos":
            await self._videos_entfernen(a, youtube)
            return
        if a["art"] == "neu" and not a["ziel"]:
            s = next((s for s in self.daten["sicherungen"] if s["id"] == a["sicherung"]), None)
            if s is None:
                raise QuellenFehler("Diese Sicherung gibt es nicht mehr.", "weg")
            a["ziel"] = await youtube.playlist_anlegen(s)
            await self._sichern()
        elif await youtube.playlist_kopf(a["ziel"]) is None:
            raise QuellenFehler("Die Zielplaylist gibt es nicht mehr.", "weg")
        # Abgleich, auch nach Neustart oder Abbruch der Verbindung: Nichts doppelt einfügen. ``drin`` merkt sich Eingefügtes,
        # das YouTube noch nicht anzeigt.
        v = await self._vergleichen(a["ziel"], a["quellen"])
        fertig = v["drin"] | set(a["drin"])
        a["offen"] = [x for x in (v["dazu"] if a["art"] == "zusammen" else a["offen"]) if x["id"] not in fertig]
        if not a["bereit"]:
            a.update(gesamt=len(a["offen"]), bereit=True)
        await self._sichern()
        nicht = []
        while a["offen"]:
            if not self._gilt(a):
                return
            video = a["offen"][0]
            try:
                await youtube.video_einfuegen(a["ziel"], video["id"])
                a["drin"].append(video["id"])
            except QuellenFehler as err:
                if err.grund == "videoAlreadyInPlaylist":
                    a["drin"].append(video["id"])
                elif err.grund in NICHT_DA:
                    nicht.append(video["titel"])
                else:
                    raise
            a["offen"].pop(0)
            a["versuche"] = 0
            await self._sichern()
            await asyncio.sleep(PAUSE)
        if not self._gilt(a):
            return
        if a["art"] == "zusammen" and (p := self._playlist(a["ziel"]))["name"] != a["name"]:
            await youtube.playlist_umbenennen(a["ziel"], a["name"])
            p["name"] = a["name"]
        bleibt = await self._quellen_loeschen(a, youtube) if a["loeschen"] else []
        await self._ziel_neu_lesen(a, youtube)
        if nicht and not bleibt and a["art"] == "neu":
            a["fehler"] = f"{len(nicht)} Videos gibt es bei YouTube nicht mehr."
        elif bleibt:
            a["fehler"] = f"Nicht gelöscht, weil sich nicht alle Videos übernehmen ließen: {', '.join(bleibt)}"
        a["stand"] = "fertig"
        await self._geaendert()
        await self._sichern()

    async def _mehrere_loeschen(self, a: dict[str, Any]) -> None:
        try:
            while a["offen"] and self._gilt(a):
                await self._loeschen(a["offen"][0]["id"])
                a["offen"].pop(0)
                a["versuche"] = 0
                await self._sichern()
                await asyncio.sleep(PAUSE)
            a["stand"] = "laeuft" if a["offen"] else "fertig"
        finally:
            await self._geaendert()
        await self._sichern()

    async def _videos_entfernen(self, a: dict[str, Any], youtube: YouTube) -> None:
        """Angehakte Videos. Die Einträge werden nur einmal bestimmt, damit nach einer Pause kein zweites Exemplar geht."""
        liste = a["quellen"][0]
        try:
            if not a["bereit"]:
                je: dict[str, list[str]] = {}
                try:
                    for e in await youtube.playlist_eintraege(liste):
                        je.setdefault(e["id"], []).append(e["eintrag"])
                except QuellenFehler as err:
                    if err.grund != "playlistNotFound":
                        raise
                for x in a["offen"]:
                    da = je.get(x["id"], [])
                    x["eintrag"] = da[x["nr"]] if x["nr"] < len(da) else ""
                a["bereit"] = True
                await self._sichern()
            while a["offen"] and self._gilt(a):
                x = a["offen"][0]
                if x["eintrag"]:  # leer: inzwischen schon weg
                    await youtube.eintrag_loeschen(x["eintrag"])
                a["offen"].pop(0)
                self._exemplar_heraus(liste, x["id"], x["nr"])
                a["versuche"] = 0
                await self._sichern()
                await asyncio.sleep(PAUSE)
            if not a["offen"]:
                a["stand"] = "fertig"
        finally:
            await self._geaendert()
        await self._sichern()

    def _exemplar_heraus(self, liste: str, video: str, nr: int) -> None:
        for p in self._stand()["liste"]:
            if p["id"] == liste:
                stellen = [i for i, v in enumerate(p["videos"]) if v["id"] == video]
                if nr < len(stellen):
                    del p["videos"][stellen[nr]]
                    p["anzahl"] = len(p["videos"])
        for a in self.daten["auftraege"]:  # spätere Exemplare desselben Videos rücken auf
            for x in a["offen"] if a["art"] == "videos" else []:
                if x["liste"] == liste and x["id"] == video and x["nr"] > nr:
                    x["nr"] -= 1

    async def _entruempeln(self, a: dict[str, Any], youtube: YouTube) -> None:
        """Playlist für Playlist frisch lesen und nur herausnehmen, was YouTube wirklich nicht mehr hat."""
        try:
            while a["offen"] and self._gilt(a):
                liste = a["offen"][0]["liste"]
                rest = [x for x in a["offen"] if x["liste"] != liste]
                try:
                    weg, behalten = await youtube.playlist_verschwundene(liste)
                except QuellenFehler as err:
                    if err.grund != "playlistNotFound":
                        raise
                    weg, behalten = [], 0  # inzwischen gelöscht
                fertig = a["gesamt"] - len(a["offen"])
                a["offen"] = [{"id": e["id"], "liste": liste, "eintrag": e["eintrag"]} for e in weg] + rest
                a["gesamt"] = fertig + len(a["offen"])
                while a["offen"] and a["offen"][0]["liste"] == liste and self._gilt(a):
                    await youtube.eintrag_loeschen(a["offen"][0]["eintrag"])
                    self._herausnehmen(liste, a["offen"].pop(0)["id"])
                    a["versuche"] = 0
                    await self._sichern()
                    await asyncio.sleep(PAUSE)
                a["behalten"] += behalten
            if not a["offen"]:
                a["stand"] = "fertig"
                if a["behalten"]:
                    a["fehler"] = f"{a['behalten']} davon kennt YouTube doch noch, sie bleiben drin."
        finally:
            await self._geaendert()
        await self._sichern()

    def _herausnehmen(self, liste: str, video: str) -> None:
        """Auch aus der geladenen Kopie, denn YouTube zeigt Entferntes manchmal noch eine Weile."""
        for p in self._stand()["liste"]:
            if p["id"] == liste:
                for i, v in enumerate(p["videos"]):
                    if v["id"] == video and not v["da"]:
                        del p["videos"][i]
                        p["anzahl"] = len(p["videos"])
                        return

    async def _quellen_loeschen(self, a: dict[str, Any], youtube: YouTube) -> list[str]:
        """Nur löschen, was nachweislich ganz im Ziel steht. Gibt die Namen der übrig gebliebenen zurück."""
        bleibt = []
        for q in a["quellen"]:
            if not self._gilt(a):
                return bleibt
            if await youtube.playlist_kopf(q) is None:
                continue  # schon gelöscht, z. B. vor einem Neustart
            videos = await youtube.playlist_videos(q)
            soll = {v["id"] for v in videos if v["da"]}
            for versuch in range(4):  # YouTube zeigt Eingefügtes manchmal erst nach einer Weile
                fehlt = soll - {v["id"] for v in await youtube.playlist_videos(a["ziel"])}
                if not fehlt or versuch == 3:
                    break
                await asyncio.sleep(NACHSEHEN)
            if fehlt:
                bleibt.append(next((p["name"] for p in self._stand()["liste"] if p["id"] == q), q))
            elif self._gilt(a):
                await self._loeschen(q, videos)
                await asyncio.sleep(PAUSE)
        return bleibt

    async def _ziel_neu_lesen(self, a: dict[str, Any], youtube: YouTube) -> None:
        stand = self._stand()
        videos = await youtube.playlist_videos(a["ziel"])
        p = next((p for p in stand["liste"] if p["id"] == a["ziel"]), None)
        if p is None:
            s = next((s for s in self.daten["sicherungen"] if s["id"] == a.get("sicherung")), {})
            p = {"id": a["ziel"], "name": a["name"], "angelegt": dt_util.utcnow().isoformat(timespec="seconds"), "bild": "",
                 "sicht": s.get("sicht") or "private"}
            stand["liste"].append(p)
        p.update(videos=videos, anzahl=len(videos))
