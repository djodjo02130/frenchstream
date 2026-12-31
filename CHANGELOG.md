# Changelog

## 1.10.22

- Fix absence de son (aucune piste audio) dans Stremio sur les vidéos vidzy avec VF/VO séparées et plusieurs qualités : seule la meilleure qualité est désormais proposée pour ces vidéos, avec toutes les pistes audio et les sous-titres.

## 1.10.21

- Fix lecture infinie dans Stremio (logo loading) : les playlists HLS vidzy/FSvid listent leurs sous-playlists (`v_src/index.m3u8`, `a0/index.m3u8`) **sans** la signature `?s=TOK&e=EXP` ; le lecteur du site la rajoutait en JS (`videojs.Vhs.xhr.beforeRequest`), Stremio ne l'exécute pas → 403 sur chaque sous-playlist/segment. Ajout d'un proxy HLS local (`/hls/playlist.m3u8`) qui télécharge les playlists, propage les paramètres de requête aux sous-playlists et segments, et réécrit les URIs (sous-playlists via le proxy, segments en absolu signé). `formatStreams` route les flux HLS via ce proxy en dérivant l'URL de base de la requête Stremio (`x-forwarded-host`/`Host`).

## 1.10.20

- Debug: log streams returned

## 1.10.19

- Fix lenteur lecture Stremio : timeout resolver 10s → 5s (vidzy/uqload/voe <600ms, premium/filmoon timeout rapide)

## 1.10.18

- Fix vidzy (et premium/FSvid) : le lecteur a migré de l'IIFE obfusquée vers un lecteur **videojs** qui expose la source m3u8 en clair dans une var JS `SRC="https:\/\/host\/hls\/.../master.m3u8?s=TOK&e=EXP"` (slashes échappés, token de signature déjà inclus). Les anciens patterns (`src:"…"`, IIFE sandbox, JS packé) ne matchaient plus ce format → `resolveVidzy` renvoyait `null`, donc zéro stream pour les films servis uniquement par vidzy (ex. newsid 15141958). Nouveau helper `extractVideojsSrc` (dé-échappe `\/`, filtre le leurre `/troll/`), appelé en chemin principal dans `resolveVidzy` et `resolvePremium` avant les anciens chemins conservés en fallback.

## 1.10.17

- Fix son sans image dans Stremio (lecteur interne, Windows) : les CDN premium et vidzy inspectent le `User-Agent`. Face a celui de ffmpeg par defaut (`Lavf/...`) ils renvoient un leurre de 18 s en 1920x1080 (premium) ou refusent (vidzy), au lieu du film. Le serveur de Stremio transcodant avec ffmpeg, il sondait le leurre et generait une playlist de 5 segments au lieu de 1426 : audio present, video inexploitable. `proxyHeaders.request` porte desormais un `User-Agent` navigateur sur tous les flux, et plus seulement sur ceux dont le resolver fournit deja des en-tetes (premium n'en avait aucun). Mesure : avec un UA navigateur la duree sondee passe de 18 s a 5704 s. voe n'etait pas affecte (pas de filtrage sur l'UA).

## 1.10.16

- Fix URL de base : `fstream.info` ne publie plus le miroir dans le `href` de `#mainUrl` (`href="#"` + redirection `onclick`). Le scraper prenait `#` comme BASE_URL → tout cassé (`Only absolute URLs are supported`). Résolution en chaîne landing → passerelle (`var FS_MIRROR`) → miroir, 3 sauts max (`lib/utils.js`, `parseMirrorFromHtml`).
- Fix premium (FSvid) + vidzy : la source n'est plus un littéral. `src` est une IIFE qui XOR-décode un blob base64 avec une clé dérivée de `location.hostname`, et renvoie un leurre `/troll/master.m3u8` si l'hôte ne colle pas. L'IIFE est maintenant évaluée dans un sandbox `vm` avec le vrai hostname (`decodeObfuscatedSource`), donc robuste aux changements de constantes.
- Fix filmoon : nouveau backend (vidaraa.cc) en `POST /api/stream {filecode, device}` → `streaming_url`. L'ancien flux 5 étapes (details → settings → challenge → attest ECDSA → playback → AES-GCM) reste en fallback pour les domaines legacy (bysebuho/bysewihe), qui répondent désormais `428 captcha_required` sur playback — non résolvable côté serveur.
- Fix uqload : la source est passée dans le JS packé (`sources:[{file:"…m3u8"}]`) au lieu de `sources:["…mp4"]` en clair — dépaquetage Dean Edwards ajouté.
- dood : `playmogo.com` est derrière un challenge JS Cloudflare (403) — non résolvable sans navigateur, reste optionnel.
- Fallback `BASE_URL` : `fs9.lol` → `fs16.lol`.
- Tests : `test/base-url.js` et `test/obfuscated-source.js` (unitaires, hors réseau) ; le smoke test complète les vieux titres par des fiches récentes du catalogue (les anciennes ne pointent que sur le backend filmoon legacy).

## 1.10.15

- Fix anti-bot : le site sert une page de challenge (889 o) qui pose le cookie `fsschal=1` via JS puis recharge. Le scraper recevait ce stub → catalogues vides (0 items). Envoi direct du cookie `fsschal=1` dans `HEADERS` (`lib/utils.js`).

## 1.10.14

- Nouveaux catalogues : Box Office (homepage), Films Commu (`/film-commu/`), Séries Commu (`/serie-commu/`)
- scrapeCatalog accepte maintenant un path FS arbitraire et le type Stremio
- Sélecteur scopé sur `#dle-content .short` (homepage a des `.short` hors-pagination)

## 1.10.13

- Fix catalogue : extraction de l'ID FS depuis `/index.php?newsid=NNN` (le HTML a migré du format slug `/films/NNN-titre.html` vers `?newsid=`)

## 1.10.12

- Fix séries : endpoint API migré de `episodes_nop_api.php?id=` vers `sx.php?p=` (l'ancien retourne 404)

## 1.10.10

- Titre FS depuis `og:title` au lieu du slug URL (via scrapeMetadata, caché)
- scrapeMetadata : priorité og:title > h1 > title

## 1.10.9

- Drapeaux après l'intitulé langue : VF 🇫🇷, VOSTFR 🇬🇧+🇫🇷, VFQ 🇨🇦, VFF 🇫🇷, VO 🇬🇧

## 1.10.8

- Langue avec drapeaux en dernière ligne de la description (pas dans le name)

## 1.10.7

- Drapeaux emoji pour les langues dans le name (gras) : 🇫🇷 VF, 🇫🇷🇬🇧 VOSTFR, 🇨🇦 VFQ, 🇫🇷 VFF, 🇬🇧 VO
- Streams : utilise `description` au lieu de `title` (deprecated)
- Séries : affichage Saison et Épisode dans la description
- Notif Pushover si le smoke test échoue

## 1.10.6

- Drapeaux emoji pour les langues
- Notif Pushover si le smoke test échoue

## 1.10.5

- Fix faux VF : si `vostfr` existe dans les langs d'un player, `default` = VOSTFR (pas VF)

## 1.10.4

- Fix faux VF : dédupliquer si l'URL VF est identique à VOSTFR (même vidéo, mauvais tag langue)
- Bump actions/checkout v4 → v6, actions/setup-node v4 → v6

## 1.10.3

- Fix build Docker multi-arch (platforms au pluriel + default ARG)
- Fix fetch is not a function en CI (require node-fetch top level)
- Fix dependabot.yml (ecosystem npm + ignore vulns SDK Stremio)
- Fix CVE path-to-regexp (override 0.1.7 → 0.1.12)
- CodeQL Action v3 → v4
- Mise à jour README

## 1.10.2

- Smoke test : recherche film/série, scrape streams, résolution par player
- Workflow CI quotidien + sur chaque push/PR
- Lancement manuel possible (workflow_dispatch)

## 1.10.1

- Sécurité : ajout workflow CodeQL (analyse code hebdomadaire)
- Ajout SECURITY.md (politique de sécurité)
- Ajout LICENSE (MIT)
- Activation Dependabot vulnerability alerts

## 1.10.0

- CI/CD : GitHub Actions build & push vers GHCR sur chaque push main
- Images pré-buildées par architecture (amd64, aarch64, armv7)
- config.yaml : champ `image` pour installation HA sans build local

## 1.9.1

- Fix permissions scripts s6-overlay (chmod +x run/finish)

## 1.9.0

- Restructuration projet au standard Home Assistant addon
- Dockerfile refait : s6-overlay (rootfs/etc/services.d/) au lieu de CMD
- Ajout traductions options HA (en.yaml, fr.yaml)
- Ajout DOCS.md (onglet documentation dans HA)
- Synchronisation version manifest Stremio

## 1.8.1

- Affichage streams simplifié : nom du player en titre, langue + titre FS en description (ex: "Vidzy" / "VF - Reconnu Coupable")

## 1.8.0

- Migration du scraper vers les APIs JSON de FrenchStream (film_api.php, episodes_nop_api.php)
- Les données players ne sont plus dans les attributs HTML data-* mais chargées via les APIs JSON internes
- Films : GET /engine/ajax/film_api.php?id={newsId} → players par langue (VF, VOSTFR, VFQ, VFF)
- Séries : GET /engine/ajax/episodes_nop_api.php?id={newsId} → épisodes par langue (VF, VOSTFR, VO)

## 1.7.0

- Métadonnées TMDB en français (ou langue choisie) dans le meta handler : titre, synopsis, genres, casting, bande-annonce
- Fonctionne pour les IDs IMDB (`tt`) via `/find` et les IDs FS (`fs:`) via `data-tagz`
- Langue configurable dans Stremio (14 langues : fr-FR, en-US, es-ES, de-DE, etc.) — défaut : fr-FR
- Fallback inchangé sans clé TMDB (Cinemeta pour `tt`, scrape FS pour `fs:`)

## 1.6.0

- Ajout du meta handler TMDB : métadonnées complètes en français via l'API TMDB pour les IDs IMDB et FS
- Poster HD (w500), background (w1280), genres, réalisateur, casting (top 10), bandes-annonces YouTube
- Cache métadonnées TMDB (TTL 2h)
- Fallback sur scrape FS ou Cinemeta si TMDB échoue ou pas de clé

## 1.5.2

- Résolution titre via TMDB API (`/find/{imdb_id}`) pour le stream handler — plus besoin de Cinemeta si clé TMDB configurée
- Fallback automatique sur Cinemeta si TMDB indisponible

## 1.5.1

- Ajout logs détaillés résolution IMDB : méthode utilisée (TMDB/Cinemeta), erreurs API, scrape data-tagz

## 1.5.0

- Résolution IMDB via TMDB : extraction de `data-tagz` (ID TMDB) des pages FS → API TMDB → IMDB ID
- Clé API TMDB configurable dans Home Assistant (`tmdb_api_key`) ou via variable d'env `TMDB_API_KEY`
- Fallback automatique sur Cinemeta si pas de clé TMDB ou si la résolution échoue
- Cache TMDB IDs (24h)

## 1.4.0

- Résolution IMDB IDs dans le catalogue via Cinemeta search — Cinemeta fournit automatiquement les métadonnées
- Fallback `fs:` si Cinemeta ne trouve pas le titre
- Logs catalogue et résolution IMDB

## 1.3.2

- Ajout cache sur `findFsPageUrl` (TTL 2h) — évite les requêtes HTTP redondantes entre meta et stream

## 1.3.1

- Log des recherches catalogue (query + nombre de résultats)

## 1.3.0

- Ajout du meta handler : titre, poster, synopsis, année, genres, réalisateur, acteurs pour les films/séries du catalogue FS
- Cache métadonnées (TTL 2h, max 200 entrées)
- Refactoring `findFsPageUrl` partagé entre meta et stream handlers

## 1.2.3

- Ajout timeout 5s sur tous les fetch des resolvers (évite les blocages sur serveurs lents)

## 1.2.2

- Ajout de logs détaillés : stream handler, resolvers (timing, cache hit), étapes Filmoon

## 1.2.1

- Fix Filmoon : suivre les redirections kakaflix.lol → bysebuho.com avant résolution
- Suppression du fallback `(web)` : les streams non résolus sont ignorés (liens morts, etc.)
- Log des streams skippés pour debug

## 1.2.0

- Ajout du resolver Filmoon : résolution via API (challenge/attest ECDSA P-256 + déchiffrement AES-256-GCM)
- 6/6 resolvers fonctionnels : Premium, Vidzy, Uqload, Voe, Dood, Filmoon — plus de fallback navigateur
- Suppression de Netu (non supporté, inutile)

## 1.1.1

- Fix Uqload : ajout du header Referer (requis pour servir video/mp4, sinon erreur `error_wrong_ip`)

## 1.1.0

- Ajout du module `lib/resolvers.js` : résolution des URLs embed en liens vidéo directs
- Resolvers implémentés : Premium/FSvid (.m3u8), Vidzy (.m3u8), Uqload (.mp4), Voe (.m3u8), Dood (.mp4)
- Fallback `externalUrl` (ouverture navigateur) pour Filmoon et Netu
- `formatStreams()` désormais async avec résolution parallèle (`Promise.allSettled`)
- Support `behaviorHints` : `notWebReady` pour HLS, `proxyHeaders` pour les Referer requis
- Ajout du cache `resolved` (TTL 30min, max 300 entrées) — Dood exclu (URLs temporaires)
- Champ `player` ajouté aux objets stream du scraper

## 1.0.2

- Fix: ajout de `init: false` dans config.yaml (corrige l'erreur s6-overlay PID 1)
- Fix: suppression des services s6 v2 obsolètes (`/etc/services.d/`)
- Ajout de `build.yaml` avec images de base HA officielles par architecture
- Simplification du Dockerfile (install Node.js via apk directement)

## 1.0.1

- Fix: ajout du support s6-overlay pour Home Assistant (service dans `/etc/services.d/`)
- Fix: installation automatique de Node.js si absent de l'image de base
- Fix: remplacement de `--only=production` par `--omit=dev` (npm moderne)
- Fix: correction de l'URL du dépôt GitHub dans le badge HA

## 1.0.0

- Version initiale
- Catalogue films et séries avec pagination
- Recherche par titre
- Extraction des streams multi-players (Vidzy, Uqload, Voe, Dood, Filmoon, Netu, FSvid)
- Support multi-langues (VF, VOSTFR, VFF, VFQ)
- Résolution IMDB via Cinemeta
- URL dynamique FrenchStream via fstream.info
- Support Docker standalone et Home Assistant addon
