# Gym Membership Manager

Starter application: React + Vite frontend, Express API, and SQL Server Express database using Windows Authentication.

## Requirements

- Windows 10/11, 64-bit
- Node.js 22 or newer
- SQL Server Express and the `GymMembershipManager` database
- Microsoft ODBC Driver 18 for SQL Server

## 1. Configure the database

1. Open `server/.env.example` and make a copy named `server/.env`.
2. Confirm `DB_SERVER` matches the Server name shown in SSMS (the default in this file is `localhost\\SQLEXPRESS`).
3. Confirm `DB_DATABASE` matches your database name.
4. Keep `DB_DRIVER=ODBC Driver 18 for SQL Server` and `DB_TRUST_CERT=true` for a local development database.
5. No DB_USER or DB_PASSWORD is needed. The app uses the Windows account running Node.js.
6. Replace `JWT_SECRET` with a long random value.

## 2. Install dependencies

Open Command Prompt in this project folder and run:

```bash
npm run install:all
```

## 3. Start the app

```bash
npm run dev
```

Open http://localhost:5173. API health check: http://localhost:5000/api/health.

## 4. Create the first admin

Send a POST request to `/api/setup/admin` with JSON:

```json
{ "email": "admin@example.com", "password": "Choose-a-long-password" }
```

This setup route only works while the Profiles table is empty.

## Troubleshooting

- If the ODBC driver cannot be found, install **Microsoft ODBC Driver 18 for SQL Server** (64-bit), then restart the terminal.
- If the server cannot be found, copy the exact Server name from the SSMS connection dialog into `DB_SERVER`.
- The Windows account running the app must have permission to access the database. In SSMS, check that the same Windows login has a database user and appropriate permissions.
- Do not put SQL credentials in `.env`; this project uses Windows Authentication.
