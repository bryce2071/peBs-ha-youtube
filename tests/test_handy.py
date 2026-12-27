"""Wiedergabe in der YouTube-App auf dem Handy (Sensor „Media session“)."""

from types import SimpleNamespace

from conftest import HANDY, STATUS, UHR, HomeAssistantError, vid
import pytest
from test_kern import abo, bauen, folge, lauf, tv

APP = "com.google.android.youtube"


def melden(k, hass, state, n=None, stelle=None, titel=None, alt=None):
    vorher = alt or hass.states.get(HANDY) or SimpleNamespace(attributes={})
    a = {} if n is None else {f"title_{APP}": titel or f"Episode {n}", f"duration_{APP}": (1200 + n) * 1000,
                              f"playback_position_{APP}": int(stelle * 1000), f"playback_state_{APP}": state,
                              f"artist_{APP}": "null", "title_com.spotify.music": "Lied"}
    hass.states.setzen(HANDY, state, **a)
    k.handys._geaendert(SimpleNamespace(data={"entity_id": HANDY, "old_state": vorher}))


async def mit_handy(hass):
    k = await bauen(hass)
    await k.async_dienst("serie_hinzufuegen", {"link": "@test1"})
    melden(k, hass, "unavailable")
    await k.async_dienst("einstellungen", {"handys": [HANDY]})
    return k


def anfragen(hass):
    return [d for n, d in hass.aufrufe if n == "mobile_app_mein_handy"]


def test_auswahl(hass):
    async def ablauf():
        k = await bauen(hass)
        assert [a["id"] for a in k.ansicht["handys"]["auswahl"]] == [HANDY]
        assert k.ansicht["handys"]["gewaehlt"] == []  # ohne Auswahl wird nichts mitgeschrieben
        with pytest.raises(HomeAssistantError):
            await k.async_dienst("einstellungen", {"handys": ["sensor.akku"]})
        await k.async_dienst("einstellungen", {"handys": [HANDY]})
        assert (await bauen(hass, False)).daten["handys"] == [HANDY]

    lauf(ablauf())


def test_stelle_kommt_zurueck(hass):
    async def ablauf():
        k = await mit_handy(hass)
        melden(k, hass, "Playing", 8, 6)
        assert folge(k, 8)["stelle"] == 6 and k.ansicht["handys"]["laeuft"][0]["spielt"]
        UHR.vor(30)
        await k._takt()
        assert not anfragen(hass)
        UHR.vor(31)
        await k._takt()
        assert anfragen(hass) == [{"message": "command_update_sensors"}]
        melden(k, hass, "Playing", 8, 67)
        UHR.vor(20)
        melden(k, hass, "Paused", 8, 80)
        assert folge(k, 8)["stelle"] == 80 and not folge(k, 8)["geschaetzt"]
        assert not k.ansicht["handys"]["laeuft"][0]["spielt"]
        UHR.vor(100)
        await k._takt()
        assert len(anfragen(hass)) == 1  # angehalten: seltener fragen
        assert (await k.async_dienst("abspielen", {}))["stelle"] == 80  # am Fernseher geht es dort weiter

    lauf(ablauf())


def test_neustart_zaehlt_nicht_als_messung(hass):
    async def ablauf():
        k = await mit_handy(hass)
        await k.async_dienst("folge_aendern", {"folge": vid(8), "stelle": "15:00"})
        melden(k, hass, "Playing", 8, 175, alt=SimpleNamespace(attributes={"restored": True}))
        melden(k, hass, "Playing", 8, 175)
        assert folge(k, 8)["stelle"] == 900 and not k.ansicht["handys"]["laeuft"]
        melden(k, hass, "Playing", 8, 910)
        assert folge(k, 8)["stelle"] == 910

    lauf(ablauf())


def test_ende_und_naechste_folge(hass):
    async def ablauf():
        k = await mit_handy(hass)
        melden(k, hass, "Playing", 8, 1100)
        UHR.vor(120)
        melden(k, hass, "Playing", 9, 12)  # Autoplay: 8 lief bis zum Schluss
        assert folge(k, 8)["gesehen"] and folge(k, 9)["stelle"] == 12
        UHR.vor(60)
        melden(k, hass, "Playing", 20, 5, titel="Fremdes Video")
        assert not folge(k, 9)["gesehen"] and folge(k, 9)["stelle"] == 12 and not k.ansicht["handys"]["laeuft"]
        melden(k, hass, "Playing", 10, 1190)
        assert folge(k, 10)["gesehen"]

    lauf(ablauf())


def test_auf_diesem_geraet(hass):
    async def ablauf():
        k = await mit_handy(hass)
        k.handys.geoeffnet(abo(k)["id"], vid(8))
        UHR.vor(16)
        await k._takt()
        await k._takt()
        assert len(anfragen(hass)) == 1
        melden(k, hass, "Playing", 8, 10, titel="Übersetzter Titel")
        assert folge(k, 8)["stelle"] == 10

    lauf(ablauf())


def test_fernseher_und_hand_gehen_vor(hass):
    async def ablauf():
        k = await mit_handy(hass)
        tv(hass, "playing", 8, 500)
        await k._takt()
        melden(k, hass, "Playing", 8, 20)
        assert folge(k, 8)["stelle"] == 500
        hass.states.setzen(STATUS, "off")
        await k._takt()
        melden(k, hass, "Playing", 9, 20)
        await k.async_dienst("folge_aendern", {"folge": vid(9), "gesehen": True})
        melden(k, hass, "Playing", 9, 60)
        assert folge(k, 9)["gesehen"] and folge(k, 9)["stelle"] == 0

    lauf(ablauf())
