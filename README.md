# FH Digihub

Digitale Fachanwendung zur Dokumentation von Fällen im Bereich **Frühe Hilfen**, entwickelt für die Schutzengel GmbH Flensburg. Die Anwendung ermöglicht Fachkräften die strukturierte Erfassung und Verwaltung von Familienfällen, Kontakten, Formularen und Zielvereinbarungen sowie eine rollenbasierte Statistikübersicht.

---

## Inhaltsverzeichnis

- [Tech-Stack](#tech-stack)
- [Architektur](#architektur)
- [Voraussetzungen](#voraussetzungen)
- [Lokale Entwicklung](#lokale-entwicklung)
- [Umgebungsvariablen](#umgebungsvariablen)
- [Datenbankschema](#datenbankschema)
- [Rollen & Berechtigungen](#rollen--berechtigungen)
- [Verschlüsselung personenbezogener Daten](#verschlüsselung-personenbezogener-daten)
- [Anwendungsrouten](#anwendungsrouten)
- [API-Übersicht](#api-übersicht)
- [Produktiv-Deployment](#produktiv-deployment)
- [Nützliche Befehle](#nützliche-befehle)
- [Projektstruktur](#projektstruktur)

---

## Tech-Stack und Architektur

| Bereich           | Technologie                                        |
| ----------------- | -------------------------------------------------- |
| Frontend          | Angular 20, Bootstrap 5, Bootstrap Icons, Chart.js |
| Backend           | Node.js, Express 5, TypeScript                     |
| Datenbank         | PostgreSQL 15                                      |
| ORM               | Prisma 7                                           |
| Authentifizierung | Keycloak 26 (OIDC / Bearer-Token)                  |
| Containerisierung | Docker / Docker Compose                            |
| Shared Types      | Prisma-generierte Typen (gemeinsam genutzt)        |

---

Das Projekt ist als **Monorepo** aufgebaut:

```
FH_Digihub/
├── frontend/          # Angular-SPA
├── backend/           # Express-REST-API
├── shared/            # Gemeinsam genutzte Typen (Prisma, Request-Schemas in api/, Keycloak-Config)
├── docker-compose.yaml          # Produktiv-Stack
└── docker-compose-dev.yaml      # Entwicklungsinfrastruktur (Keycloak + DB)
```

**Datenfluß:**

```
Browser (Angular)
    │  HTTP + Bearer-Token
    ▼
Express Backend (Port 3000)
    │  Passport.js (Bearer-Token-Validierung gegen Keycloak)
    ▼
Keycloak (OIDC – Authentifizierung & Token-Ausstellung)
    │
    ▼
PostgreSQL (Anwendungsdaten via Prisma)
```

Die Prisma-Client-Typen werden in `shared/generated/prisma` generiert und sowohl im Frontend als auch im Backend genutzt, sodass Typen nie doppelt gepflegt werden müssen.

---

## Voraussetzungen

- **Node.js** 24
- **npm** ≥ 11
- **Docker** + **Docker Compose** (für Keycloak und PostgreSQL)
- **Angular CLI** (`npm install -g @angular/cli`)

---

## Lokale Entwicklung

### Schnellstart

Nach einmaligem `npm install` (Root, `backend/`, `frontend/`) und `cp .env.example .env`:

```bash
npm run dev
```

Das startet die Dev-Infrastruktur (wartet auf gesunde DB-Container), führt `prisma migrate dev` + `generate:keycloak` aus (Schema- und Realm-Sync) und startet Backend (nodemon) und Frontend (`ng serve`) parallel in einem Terminal — Hot-Reload bleibt für beide erhalten. Zum Stoppen der Infrastruktur: `npm run infra:down`.

Die einzelnen Schritte lassen sich auch separat ausführen (z. B. zum Debuggen): `npm run infra:up`, `npm run db:sync`, `npm run kc:sync`, `npm run dev:backend`, `npm run dev:frontend`.

### Manueller Ablauf (Einzelschritte)

#### 1. Infrastruktur starten (Keycloak + Datenbank)

```bash
docker compose -f docker-compose-dev.yaml up -d
```

Startet:

- **PostgreSQL** für die Anwendungsdaten auf Port `5432`
- **Keycloak** auf Port `8090` (Admin-UI: `http://localhost:8090`, User: `admin`, Passwort: `admin`)
- **Mailpit** (`demo-mail`) fängt alle von Keycloak verschickten Mails ab (Einladungen, Passwort-Resets) – Web-UI auf `http://localhost:8025`

Das Keycloak-Realm `fh-realm` wird beim Start automatisch aus `shared/keycloak-config/` importiert.

#### 2. Abhängigkeiten installieren

```bash
# Root-Abhängigkeiten
npm install

# Backend
cd backend && npm install

# Frontend
cd frontend && npm install
```

#### 3. Umgebungsvariablen konfigurieren

```bash
cp .env.example .env
```

Die Standardwerte in der `.env` (Projekt-Root) passen zur Dev-Infrastruktur aus Schritt 1 und müssen für die lokale Entwicklung nicht geändert werden.

#### 4. Datenbank migrieren & Keycloak-Benutzer anlegen

```bash
cd backend
npm run db:dev           # Prisma-Migrationen ausführen + Client generieren
npm run generate:keycloak  # Test-Benutzer in Keycloak anlegen
```

Optional – Datenbank mit Testdaten befüllen:

```bash
cd backend
npm run populate
```

#### 5. Backend starten

```bash
cd backend
npm run dev   # nodemon + ts-node, Hot-Reload aktiv
```

Backend läuft auf `http://localhost:3000`.

#### 6. Frontend starten

```bash
cd frontend
npm start     # ng serve
```

Frontend läuft auf `http://localhost:4200`.

---

## Umgebungsvariablen

Alle Variablen werden in **einer einzigen `.env` im Projekt-Root** gesetzt (Vorlage: `.env.example`). Backend, Frontend-Container und beide `docker-compose*.yaml` lesen daraus – nichts muss mehr an mehreren Stellen gepflegt werden.

| Variable               | Beschreibung                                       | Standardwert                                       |
| ----------------------- | --------------------------------------------------- | ----------------------------------------------------- |
| `POSTGRES_DB`           | Name der Anwendungs-Datenbank                       | `db`                                                |
| `POSTGRES_USER`         | Anwendungs-DB-Benutzer                              | `postgres`                                          |
| `POSTGRES_PASSWORD`     | Anwendungs-DB-Passwort                              | `postgres`                                          |
| `DATABASE_URL`          | PostgreSQL-Connection-String (Backend außerhalb Docker) | `postgresql://postgres:postgres@localhost:5432/db` |
| `KEYCLOAK_DB_NAME`      | Name der Keycloak-Datenbank                         | `keycloak`                                          |
| `KEYCLOAK_DB_USER`      | Keycloak-DB-Benutzer                                | `keycloak`                                          |
| `KEYCLOAK_DB_PASSWORD`  | Keycloak-DB-Passwort                                | `secret`                                            |
| `KC_ADMIN_USER`         | Keycloak-Admin-Username (Bootstrap + Admin-Client)  | `admin`                                             |
| `KC_ADMIN_PASSWORD`     | Keycloak-Admin-Passwort                             | `admin`                                             |
| `KC_ADMIN_CLIENT_ID`    | Service-Account-Client, mit dem das Backend Benutzer in Keycloak verwaltet | `fh-backend` |
| `KC_ADMIN_CLIENT_SECRET`| Secret dieses Clients; `npm run generate:keycloak` überträgt es auf den Client | `fh-backend-dev-secret` |
| `KEYCLOAK_PORT`         | Host-Port für Keycloak (beide Compose-Dateien); nicht `8080`, da `docker-compose.yaml` den Frontend-Container ebenfalls auf Host-Port `8080` legt | `8090` |
| `FRONTEND_PORT`         | Host-Port des Frontend-Containers (`docker-compose.yaml`) | `8080` |
| `BACKEND_PORT`          | Host-Port des Backend-Containers (`docker-compose.yaml`) | `3000` |
| `KC_BASE_URL`           | Extern erreichbare Keycloak-URL (Browser + Host-Dev-Backend); der containerisierte Backend-Service in `docker-compose.yaml` überschreibt seine eigene Kopie auf `http://keycloak:8080` | `http://localhost:8090` |
| `KC_REALM`              | Keycloak-Realm-Name (Änderung erfordert auch manuelles Anpassen von `shared/keycloak-config/realm-import.json`) | `fh-realm` |
| `KC_CLIENT`             | Keycloak-Client-ID (siehe Hinweis bei `KC_REALM`)   | `fh-app`                                            |
| `API_BASE_URL`          | Eigene Backend-URL                                  | `http://localhost:3000`                             |
| `FRONTEND_BASE_URL`     | Frontend-URL (CORS-Whitelist)                       | `http://localhost:4200`                             |
| `PRODUCTION`            | Produktions-Flag                                    | `false`                                             |
| `UPLOAD_DIR`            | Upload-Verzeichnis; relative Pfade gelten ab `backend/` (Container überschreibt dies) | `./uploads`                                         |
| `MAX_UPLOAD_SIZE_MB`    | Maximale Upload-Größe pro Datei in MB               | `25`                                                |
| `ORG_ENCRYPTION_ENABLED`| Bietet die Verschlüsselung personenbezogener Daten an (siehe [Verschlüsselung](#verschlüsselung-personenbezogener-daten)). **Einbahnstraße:** Sobald eine Organisation sie aktiviert hat, lässt sie sich nicht mehr abschalten; das Backend startet dann nicht mehr ohne sie | `false` |

`backend/prisma/seed-prod.config.json` (Vorlage: `seed-prod.config.example.json`) bleibt bewusst eine separate, gitignorede Konfigurationsdatei – sie enthält einmalige Instanz-Seed-Daten (Organisationsname, Admin-Identität), keine Deployment-Konfiguration.

---

## Datenbankschema

Das Schema wird via Prisma verwaltet (`backend/prisma/schema.prisma`). Kernentitäten:

```
Organisation
  ├── SubOrganisation
  ├── CaseForm / GeneralForm (optional org-gebunden, sonst global)
  └── User (Rolle: Admin | Controller | OrgController | OrgCoordinator | SubOrgCoordinator | User)

Family
  ├── Child (mit Gesundheitsdaten)
  └── Caregiver (Bezugsperson, Relation: mother | father | grandparent | partner | other)

Case (Betreuungsfall, 1:1 mit Family, optional SubOrganisation zugeordnet)
  ├── CaseFormResponse[]    – Ausgefüllte Formulare
  ├── ContactDocumentation[] – Kontaktprotokolle (Intensivberatungen)
  ├── Zielvereinbarung[]    – Zielvereinbarungen mit Status (inProgress | done | failed)
  └── Handover[]            – Übergaben zwischen Fachkräften

CaseForm → CaseFormResponse   (fallbezogene Formulare)
GeneralForm → GeneralFormResponse  (allgemeine Formulare)
```

### Migrationen

```bash
# Neue Migration erstellen
cd backend
npx prisma migrate dev --name beschreibung_der_aenderung

# Prisma-Client neu generieren (nach Schema-Änderungen)
npx prisma generate
```

---

## Rollen & Berechtigungen

| Rolle                | Beschreibung                                                                | Startet auf   |
| -------------------- | ---------------------------------------------------------------------------- | ------------- |
| `Admin`              | Vollzugriff: Familien, Fälle, Formulare, User-Admin, Statistik               | `/user-admin` |
| `Controller`         | Anonyme Statistik über alle Organisationen; verwaltet globale Formulare      | `/stats`      |
| `OrgController`      | Wie `Controller`, beschränkt auf die eigene Organisation, zusätzlich Benutzerverwaltung der eigenen Organisation | `/stats`      |
| `OrgCoordinator`     | Wie `User`, zusätzlich Lesezugriff auf Fälle/Familien der eigenen Organisation und Benutzerverwaltung der eigenen Organisation | `/dashboard`  |
| `SubOrgCoordinator`  | Wie `User`, zusätzlich Lesezugriff auf Fälle/Familien der eigenen Unterorganisation | `/dashboard`  |
| `User`               | Standardzugriff: Familien, eigene Fälle, Formulare                           | `/dashboard`  |

### Benutzerverwaltung

Admins legen Benutzer unter `/user-admin` an; `OrgController` und `OrgCoordinator` verwalten dort die Benutzer ihrer eigenen Organisation (keine Rollen `Admin`/`Controller`, kein Löschen, kein Wechsel der Organisation). Das Backend erstellt dabei das Keycloak-Konto über den Service-Account-Client `fh-backend` und gleichzeitig den App-Benutzer – Rolle und Organisation stehen damit schon vor dem ersten Login fest. Existiert in Keycloak bereits ein Konto mit derselben E-Mail, wird es verknüpft statt dupliziert. Für das erste Passwort gibt es zwei Wege:

- **Einladung (Standard):** Keycloak verschickt eine Mail mit einem Link (7 Tage gültig) zum Setzen des Passworts und Bestätigen der E-Mail-Adresse.
- **Temporäres Passwort:** Das Passwort wird dem Admin einmalig angezeigt und muss beim ersten Login geändert werden. Es wird nirgends gespeichert.

Einladungen lassen sich erneut senden, temporäre Passwörter neu vergeben und Konten sperren/entsperren. Rollen werden ausschließlich in der App-Datenbank (`User.role`) gepflegt, nicht in Keycloak. Wer sich mit einem Keycloak-Konto anmeldet, das nicht über die App angelegt wurde, bekommt weiterhin automatisch die Rolle `User` ohne Organisation.

### Keycloak-Login & E-Mails

Login-Seiten und Mails von Keycloak nutzen das Theme `famdok` aus `shared/keycloak-config/themes/famdok/` (in beiden Compose-Dateien nach `/opt/keycloak/themes` gemountet, im Realm als Login- und E-Mail-Theme gesetzt). Die Oberfläche ist auf Deutsch, „Passwort vergessen?“ ist aktiv (Link 30 Minuten gültig).

- `login/resources/css/famdok.css` – Optik der Login-Seiten (Farben/Radien wie im Frontend, Dark Mode nach Systemeinstellung); Texte in `login/messages/messages_de.properties`
- `email/html/*.ftl`, `email/text/*.ftl` – Vorlagen für Einladung (`executeActions`), Passwort-Reset und E-Mail-Bestätigung, jeweils als HTML und Text; gemeinsames Layout in `html/template.ftl`
- `email/messages/messages_de.properties` – Betreffzeilen

Im Dev-Modus (`start-dev`) cached Keycloak keine Themes – Änderungen sind nach einem Reload sichtbar. Realm-Einstellungen (Theme, Sprache, Passwort-Reset) übernimmt `npm run generate:keycloak`.

Die Berechtigungen werden im Frontend über Route Guards (`roleGuard`) und im Backend über je eine `authFns`-Datei pro Ressource (`backend/controller/authFns/`) durchgesetzt, die von der Passport-Bearer-Strategie mit Keycloak-Token-Validierung aufgerufen wird.

Das Dashboard (Route `/`) leitet nach dem Login automatisch rollenabhängig weiter (`Controller`/`OrgController` → `/stats`, `Admin` → `/user-admin`, alle anderen → `/dashboard`). `OrgCoordinator`/`SubOrgCoordinator` können auf ihrem Dashboard per Toggle zwischen ihren eigenen Fällen und denen ihrer Organisation/Unterorganisation wechseln.

`CaseForm`/`GeneralForm`-Definitionen können global (für alle Organisationen sichtbar) oder einer einzelnen Organisation zugeordnet sein. `Controller` verwaltet globale Formulare, `OrgController` nur die seiner eigenen Organisation.

---

## Verschlüsselung personenbezogener Daten

Personenbezogene Daten (Familien, Kinder, Bezugspersonen, Dokumentationstexte, Zielvereinbarungs-
beschreibungen, Übergabenotizen, Antworten personenbezogener Fragebögen, Anhänge) werden nur im
Browser mit dem Schlüssel der Organisation ver- und entschlüsselt. Server und Datenbank speichern
ausschließlich Chiffrat, öffentliche Schlüssel und verpackte Schlüssel.

Die Verschlüsselung ist **optional**, auf zwei Ebenen:

- **Server:** Nur wenn das Backend mit `ORG_ENCRYPTION_ENABLED=true` läuft, gibt es die
  Verschlüsselung überhaupt. Ohne die Variable (Standard) sind alle Verschlüsselungsfunktionen
  ausgeblendet, die Schlüssel-Endpunkte abgeschaltet, und alle Daten werden wie bisher im Klartext
  gespeichert.
- **Organisation:** Bei eingeschalteter Variable aktivieren die OrgCoordinators/OrgControllers einer
  Organisation die Verschlüsselung für ihre Organisation. Bis dahin arbeitet sie wie bisher.

Beides ist eine **Einbahnstraße**. Die Aktivierung einer Organisation lässt sich nicht
rückgängig machen, und sobald eine Organisation die Verschlüsselung aktiviert hat, lässt sich
`ORG_ENCRYPTION_ENABLED` nicht mehr abschalten: Ihre Daten liegen dann verschlüsselt vor und sind
nur mit den Verschlüsselungsfunktionen les- und schreibbar. Das Backend verweigert in diesem Fall
den Start ohne die Variable und nennt die betroffenen Organisationen.

- Ist sie aktiviert, richten Benutzer*innen unter **Verschlüsselung** (`/verschluesselung`)
  einmalig eine Verschlüsselungs-Passphrase ein und entsperren damit pro Tab.
- OrgCoordinators und OrgControllers aktivieren die Verschlüsselung ihrer Organisation, geben
  Zugänge nach Fingerabdruck-Vergleich frei, frieren ein und erneuern den Schlüssel unter
  **Schlüsselverwaltung** (`/schluesselverwaltung`). Jede neue Schlüsselversion trägt einen
  Nachweis, der mit der vorherigen Version erstellt wurde; Browser übernehmen eine neue Version
  nur mit gültigem Nachweis.
- Bestandsdaten werden unter `/schluesselverwaltung/migration` verschlüsselt; die Migration zum
  Löschen der Klartextspalten liegt separat in `backend/prisma/pending-migrations/`.

Wie die Verschlüsselung durch den Code läuft, beschreibt [OrgEncryption.md](OrgEncryption.md).

## Anwendungsrouten

| Route                             | Komponente                     | Erlaubte Rollen                                    |
| ---------------------------------- | ------------------------------- | ---------------------------------------------------- |
| `/dashboard`                      | Dashboard                      | User, Admin, OrgCoordinator, SubOrgCoordinator     |
| `/stats`                          | Statistik-Übersicht            | Admin, Controller, OrgController, OrgCoordinator, SubOrgCoordinator |
| `/familien`                       | Familienübersicht              | User, Admin, OrgCoordinator, SubOrgCoordinator     |
| `/create-family`                  | Familie anlegen                | User, Admin, OrgCoordinator, SubOrgCoordinator     |
| `/edit-family/:id`                | Familie bearbeiten             | User, Admin, OrgCoordinator, SubOrgCoordinator     |
| `/contact-documentation/:caseId`  | Kontaktdokumentation           | User, Admin, OrgCoordinator, SubOrgCoordinator     |
| `/surveys` / `/formulare`         | Fallbezogene Formulare         | User, Admin, OrgCoordinator, SubOrgCoordinator     |
| `/responses/:caseFormId`          | Formularantwort                | User, Admin, OrgCoordinator, SubOrgCoordinator     |
| `/general-responses`              | Allgemeine Formulare           | User, Admin, OrgCoordinator, SubOrgCoordinator     |
| `/gesundheits-daten/:caseId`      | Gesundheitsdaten Kinder        | User, Admin, OrgCoordinator, SubOrgCoordinator     |
| `/my-responses`                   | Eigene Antworten               | User, Admin, OrgCoordinator, SubOrgCoordinator     |
| `/allgemeine-formulare/*`         | Formular-Editor (allgemein)    | Admin, Controller, OrgController                   |
| `/fallbezogene-formulare/*`       | Formular-Editor (fallbezogen)  | Admin, Controller, OrgController                   |
| `/me`                             | Eigenes Profil                 | alle Rollen                                        |
| `/user-admin`                     | Benutzerverwaltung             | Admin, OrgController, OrgCoordinator               |
| `/import/survey`                  | Formulardefinition importieren | Admin                                              |
| `/all-stats`                      | Rohdaten-Ansicht               | authentifiziert                                    |
| `/error`                          | Fehlerseite                    | –                                                   |

---

## API-Übersicht

Alle Endpunkte erfordern einen gültigen Keycloak Bearer-Token im `Authorization`-Header. Das Backend läuft auf Port `3000`.

| Prefix                  | Controller                   | Beschreibung                                            |
| ----------------------- | ---------------------------- | ------------------------------------------------------- |
| `/family`               | FamilyController             | CRUD für Familien, Kinder, Bezugspersonen               |
| `/case`                 | CaseController               | CRUD für Betreuungsfälle, Zielvereinbarungen, Übergaben |
| `/case-form-definition` | CaseFormDefinitionController | Formulardefinitionen verwalten                          |
| `/case-form-response`   | CaseFormResponseController   | Formularantworten erfassen                              |
| `/general-form`         | GeneralFormController        | Allgemeine Formulare & Antworten                        |
| `/user`                 | UserController               | Benutzerverwaltung                                      |
| `/me`                   | MeRouter                     | Eigenes Profil                                          |
| `/org`                  | OrgController                | Organisationen & Sub-Organisationen                     |
| `/stats`                | StatsController              | Anonymisierte Statistiken & Auswertungen                |

### Requests

Jede Route akzeptiert genau ein Eingabeformat: ein Zod-Schema aus `shared/api`, abgeleitet von den generierten Prisma-Schemas, aber ohne verschachtelte Schreibzugriffe. Komponente, Service, Route und Controller nutzen denselben Typ. Filter werden serverseitig immer mit dem kombiniert, was der Benutzer sehen darf (`visibleCaseWhere` u. Ä.), Berechtigungen gehören also nie in Frontend-Filter.

So kommt eine neue Route dazu:

1. Schema in `shared/api` anlegen: Felder aus dem generierten `XCreateManyInput` per `.pick` übernehmen, `.strict()` nicht vergessen. Relationen sind einfache IDs, den Prisma-Aufruf baut der Controller.
2. Route mit `route()` aus `backend/util/routerUtils.ts` anlegen. Der Handler bekommt nur geparste Eingaben; `req.body` und `req.query` sind in Routern tabu (`routes/__tests__/noRawInput.test.ts`).
3. Im Frontend den Typ per `import type` nutzen, Queries mit `toQuery` aus `util/apiUtils.ts` serialisieren.
4. Eine Zeile in `controller/__tests__/requestSchemas.test.ts` ergänzen, die prüft, dass das Schema verschachtelte Schreibzugriffe ablehnt.

---

## Produktiv-Deployment

Der Produktiv-Stack baut Frontend und Backend als Docker-Images und startet alle Dienste:

```bash
docker compose up -d --build
```

**Dienste:**

| Service       | Port   | Beschreibung               |
| ------------- | ------ | -------------------------- |
| `frontend`    | `8080` (`FRONTEND_PORT`) | Angular-App (via Nginx)    |
| `backend`     | `3000` (`BACKEND_PORT`) | Express-API                |
| `keycloak`    | `8090` (`KEYCLOAK_PORT`) | Keycloak-Server |
| `app-db`      | intern | PostgreSQL Anwendungsdaten |
| `keycloak-db` | intern | PostgreSQL Keycloak-Daten  |

**Wichtige Umgebungsvariablen für Produktion** (in der Root-`.env`, siehe [Umgebungsvariablen](#umgebungsvariablen)):

```env
PRODUCTION=true
API_BASE_URL=https://your-api-domain.de
KC_BASE_URL=https://your-keycloak-domain.de
FRONTEND_BASE_URL=https://your-frontend-domain.de
POSTGRES_PASSWORD=ein-echtes-passwort
KEYCLOAK_DB_PASSWORD=ein-echtes-passwort
KC_ADMIN_PASSWORD=ein-echtes-passwort
KC_ADMIN_CLIENT_SECRET=ein-echtes-secret
```

Mit `PRODUCTION=true` startet das Backend nicht, solange `POSTGRES_PASSWORD` oder `KC_ADMIN_CLIENT_SECRET` noch die Dev-Vorgaben haben. Nach dem Ändern von `KC_ADMIN_CLIENT_SECRET` muss der Client `fh-backend` dasselbe Secret bekommen: in der Keycloak-Admin-Konsole unter *Clients → fh-backend → Credentials*.

Die Container lauschen nur auf `127.0.0.1`; nach außen führt ein Reverse-Proxy mit TLS (siehe `example.nginx.conf`). Der Bau der Images braucht Docker mit BuildKit (`docker buildx`). Für Einladungsmails muss in Keycloak unter *Realm settings → Email* ein echter SMTP-Server eingetragen sein (die Vorgabe `demo-mail` existiert nur in der Dev-Umgebung).

`KC_BASE_URL` steuert sowohl Keycloaks eigenes `KC_HOSTNAME` als auch die vom Frontend/Backend verwendete URL – ein einziger Wert genügt. Beachte: `shared/keycloak-config/realm-import.json` hardcoded aktuell `redirectUris: ["http://localhost:4200/*"]` und muss für eine echte Domain manuell angepasst werden (nicht Teil der `.env`-Konsolidierung).

### Umzug einer bestehenden Instanz (Beta → Produktion)

Übernommen werden beide Datenbanken und die Uploads. Benutzer-IDs und Passwort-Hashes kommen mit, Passwörter und Verschlüsselungs-Passphrasen gelten also weiter. Alle müssen sich einmal neu anmelden. Keycloak 24 wird beim ersten Start automatisch auf 26 migriert.

1. **Beta:** Nutzung einstellen, dann bei laufendem Stack `sudo ./backup.sh` ausführen.
2. **Produktion:** `.env` mit neuen Passwörtern und den öffentlichen URLs anlegen. `POSTGRES_USER` und `KEYCLOAK_DB_USER` wie in Beta lassen. `ORG_ENCRYPTION_ENABLED` muss denselben Wert haben (nach einer Aktivierung startet das Backend sonst nicht).
3. Nur die Datenbanken starten, einige Sekunden warten und in die leeren Datenbanken einspielen:

   ```bash
   docker compose build --pull
   docker compose up -d app-db keycloak-db
   gunzip -c app-db.sql.gz      | docker compose exec -T app-db      sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" "$POSTGRES_DB"'
   gunzip -c keycloak-db.sql.gz | docker compose exec -T keycloak-db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" "$POSTGRES_DB"'
   ```

4. Alles starten und die Uploads einspielen (im Verzeichnis mit `uploads.tar.gz`):

   ```bash
   docker compose up -d
   docker run --rm --volumes-from "$(docker compose ps -aq backend)" -v "$PWD":/backup alpine:3.22 \
     sh -c 'cd /app/dist/uploads && tar xzf /backup/uploads.tar.gz'
   ```

5. **Keycloak-Admin-Konsole** (Login noch mit dem Admin-Passwort aus Beta). Die Datenbank bringt die Beta-Einstellungen mit:
   - *Clients → fh-backend → Client scopes → Add client scope*: `kc-admin-api` als **Default**. Ohne diesen Schritt scheitert die Benutzerverwaltung mit 401.
   - *Clients → fh-backend → Credentials*: Secret neu setzen, denselben Wert in `.env` als `KC_ADMIN_CLIENT_SECRET` eintragen und `docker compose up -d backend`.
   - *Clients → fh-app*: Redirect-URI auf `https://<Frontend-Domain>/*`, **Direct access grants** aus.
   - *Realm settings → Email*: echten SMTP-Server eintragen.
   - *Realm settings → Security defenses*: Brute-Force-Schutz an. *Authentication → Policies*: Passwortrichtlinie (mindestens 8 Zeichen).
   - Realm `master`: neues Passwort für den Admin.
6. **Keine** Seeds ausführen, die Daten sind schon da. Testkonten und Testdaten löschen.

### Neue Instanz

**Instanz initialisieren:**

Vor dem ersten Login braucht eine frische Instanz einen Admin-Benutzer, eine Organisation und die Formulardefinitionen. Dafür `backend/prisma/seed-prod.config.example.json` nach `backend/prisma/seed-prod.config.json` kopieren, ausfüllen (Organisationsname, Admin-E-Mail/Name, optional der Name des Formulars, das als Abschlussdokumentation dient) und dann:

```bash
cd backend
npm run seed:prod
```

`seed-prod.config.json` ist gitignored (enthält instanzspezifische Werte, kein Code) und wird nicht committet. Das Skript ist idempotent – bereits vorhandene Organisation/Admin/Formulare werden übersprungen. Es setzt kein Keycloak-Passwort für den Admin; das initiale Passwort über die Keycloak-Admin-Konsole vergeben.

---

## Nützliche Befehle

```bash
# Dev-Infrastruktur zurücksetzen (Prisma-Reset + Keycloak neu anlegen)
./resetDevEnvironment.sh

# Datenbank mit Testdaten befüllen (Dev-Seed, idempotent)
cd backend && npm run seed:dev

# Produktivinstanz initialisieren (Admin, Org, Formulare - benötigt seed-prod.config.json)
cd backend && npm run seed:prod

# Testserver befüllen (eine Organisation, wenige Testfälle, Benutzer controller, orgcontroller,
# orgcoordinator, suborgcoordinator, user1-3 - Passwort "FamDok20")
cd backend && npm run seed:test

# Prisma Studio (Datenbank-Browser)
cd backend && npx prisma studio

# Datenbank-Schema visualisieren
cd backend && npx prisma migrate status

# Frontend-Build
cd frontend && npm run build

# Backend-Build (TypeScript kompilieren)
cd backend && npm run build

# Linting Frontend
cd frontend && npm run lint
```

---

## Projektstruktur

```
FH_Digihub/
│
├── backend/
│   ├── controller/          # Business-Logik pro Entität
│   ├── middleware/          # Passport-Auth, SuperJSON, etc.
│   ├── prisma/
│   │   ├── schema.prisma    # Datenbankschema
│   │   ├── migrations/      # Migrationsverlauf
│   │   ├── seed-dev.ts      # Entwicklungs-Seed (Testdaten)
│   │   ├── seed-prod.ts     # Produktions-Seed (Admin, Org, Formulare)
│   │   └── seed-prod.config.example.json  # Vorlage für seed-prod.config.json (nicht committet)
│   ├── routes/              # Express-Router pro Ressource
│   ├── config.ts            # Umgebungsvariablen
│   ├── loadEnv.ts           # Lädt die Root-.env (einmalig, pfadsicher)
│   ├── index.ts             # App-Einstiegspunkt
│   └── keycloak.ts          # Keycloak-Admin-Setup
│
├── frontend/
│   └── src/app/
│       ├── auth/            # Guards, Keycloak-Integration
│       ├── components/      # Wiederverwendbare Komponenten
│       ├── interceptors/    # HTTP-Interceptoren (Token, SuperJSON)
│       ├── pages/           # Seitenkomponenten (je Route eine)
│       ├── services/        # Angular-Services (API-Kommunikation)
│       ├── pipes/           # Datentransformations-Pipes
│       └── app.routes.ts    # Routing-Konfiguration
│
├── shared/
│   ├── generated/prisma/    # Auto-generierte Prisma-Typen (nicht manuell editieren)
│   ├── keycloak-config/     # Realm-Export für automatischen Import
│   └── sharedGlobals.ts     # Globale Typ-Erweiterungen
│
├── docker-compose.yaml          # Produktiv-Stack
├── docker-compose-dev.yaml      # Dev-Infrastruktur
├── .env.example                 # Vorlage für die Root-.env (alle Dienste)
└── resetDevEnvironment.sh       # Dev-Umgebung zurücksetzen
```

---

## Hinweise zur Entwicklung

- **Shared Types**: Prisma-Typen werden in `shared/generated/prisma` generiert und direkt in Frontend und Backend importiert. Nach jeder Schema-Änderung `npx prisma generate` ausführen.
- **SuperJSON**: Wird als Middleware im Backend und als HTTP-Interceptor im Frontend verwendet, um Dates und andere nicht-JSON-serialisierbare Typen korrekt zu übertragen.
- **Anonymisierte Statistiken**: Der `/stats`-Endpunkt liefert ausschließlich aggregierte, nicht-personenbezogene Daten für das Statistik-Dashboard. `Admin`/`Controller` sehen alle Organisationen; `OrgController`, `OrgCoordinator` und `SubOrgCoordinator` erhalten serverseitig erzwungen nur die Daten ihrer eigenen Organisation/Unterorganisation.
- **Formular-Sichtbarkeit**: `CaseForm`/`GeneralForm` haben ein optionales `organisationId`-Feld. `null` bedeutet global sichtbar/nutzbar, ein gesetzter Wert bindet die Definition an eine Organisation. Beim Auflisten werden Nutzern automatisch nur globale plus die Formulare der eigenen Organisation angezeigt.
