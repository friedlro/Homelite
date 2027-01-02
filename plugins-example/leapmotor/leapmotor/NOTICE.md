# Leapmotor-Client

- `api.py`, `const.py`, `p12.py`, `*_helpers.py`, `leap_api/`: aus https://github.com/kerniger/leapmotor-ha (MIT, siehe LICENSE-leapmotor-ha). Geändert für HomeLite nur `leap_api/transport.py` (Server-Prüfung mit Schlüssel-Pinning statt `--insecure`, Zugangsdaten über stdin).
- `certs/app_cert.pem`, `certs/app_key.pem`: App-Zertifikate aus https://github.com/markoceri/leapmotor-certs (`app.crt`/`app.key`, nur ohne die „Bag Attributes“-Kopfzeilen als PEM abgelegt). Nur für Interoperabilität/Forschung, Nutzung auf eigenes Risiko. Inoffizielle Schnittstelle.
