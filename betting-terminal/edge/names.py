"""Matching the same team across Kalshi, ESPN and Polymarket."""
import re
import unicodedata

# ESPN abbreviation -> Kalshi code, where they differ
NBA_CODES = {"GS": "GSW", "NO": "NOP", "NY": "NYK", "SA": "SAS", "UTAH": "UTA", "WSH": "WAS", "PHO": "PHX"}
NBA = set("ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS "
          "TOR UTA WAS".split())

ALIASES = {
    "connecticut": "uconn", "miami fl": "miami", "miami florida": "miami", "miami ohio": "miami oh",
    "mississippi": "ole miss", "southern california": "usc", "central florida": "ucf",
    "texas san antonio": "utsa", "ul monroe": "louisiana monroe", "louisiana lafayette": "louisiana",
    "florida international": "fiu", "brigham young": "byu", "southern methodist": "smu",
    "massachusetts": "umass", "sam houston state": "sam houston", "hawai i": "hawaii", "appalachian state": "app state",
}


def nba_code(abbr: str) -> str:
    return NBA_CODES.get(abbr, abbr)


def norm(name: str) -> str:
    s = unicodedata.normalize("NFKD", name or "").encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\bst\.?$", "state", s.strip())
    s = re.sub(r"\bst\.? (?=\()", "state ", s)
    s = re.sub(r"[^a-z0-9&]+", " ", s).strip()
    return ALIASES.get(s, s)
