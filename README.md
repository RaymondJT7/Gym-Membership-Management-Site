# Gym Membership Manager

## About the project

This is my Gym Membership Manager project. I created it to help a gym manage its members and keep track of their memberships and payments.

The system has an admin side where the gym can register members, manage membership plans, record payments, renew memberships and check members in.

Members can also create their own accounts and log in to view their membership details, payment history and visit history.

## What I used

- React and Vite for the frontend.
- Node.js and Express for the backend.
- Microsoft SQL Server for the database.
- JavaScript for the application.
- Windows Authentication to connect to SQL Server.

## What the system can do

- Admin login.
- Register new gym members.
- Create member accounts using a registration code.
- View and manage members.
- Manage monthly, quarterly and annual membership plans.
- Record payments.
- Renew memberships.
- Check members into the gym.
- Prevent members with expired memberships from checking in.
- View membership expiry alerts.
- View dashboard information and gym statistics.
- Allow members to log in and view their own information.

## What you need to run the project

Before running the application, make sure you have:

- Windows 10 or Windows 11.
- Node.js version 22 or newer.
- SQL Server Express.
- SQL Server Management Studio (SSMS).
- Microsoft ODBC Driver 18 for SQL Server.

## Setting up the database

1. Open SQL Server Management Studio.
2. Connect to your SQL Server using Windows Authentication.
3. Make sure the database named `GymMembershipManager` exists.
4. Open the `server` folder in the project.
5. Make a copy of `.env.example` and rename the copy to `.env`.
6. Check that the database settings match your SQL Server setup.

For my setup, the server name is `RAYMOND_LAPTOP` and the database name is `GymMembershipManager`.

The application uses Windows Authentication, so I do not need to enter a SQL username and password.

Make sure you also set your own long, random `JWT_SECRET` value in the `.env` file.

## Installing the project

Open a terminal in the main Gym Membership Manager folder and run:

```bash
npm run install:all
```

This installs the packages needed by the application.

## Running the application

Open a terminal in the main project folder and run:

```bash
npm run dev
```

Once the application has started, open this address in your browser:

http://localhost:5173

The backend API runs on:

http://localhost:5000

You can also check whether the backend and database are connected by opening:

http://localhost:5000/api/health

## Admin account

The first admin account can be created using the `/api/setup/admin` endpoint when the Profiles table is still empty.

This setup option automatically closes once an account has been created.

For my development database, the admin account has already been created.

## Running the automated tests

I added automated tests using the built-in Node.js test runner.

To run the tests:

1. Open a terminal.
2. Change into the `server` folder.
3. Run:

```bash
node --test
```

The project currently has 16 automated tests covering things like email validation, passwords, membership plans, registration codes, membership expiry and membership alerts.

## Troubleshooting

- If the database does not connect, check that the SQL Server service is running.
- Make sure the server name in `.env` matches the one you use in SSMS.
- If the ODBC driver cannot be found, check that Microsoft ODBC Driver 18 is installed.
- If you get a database permission error, check that your Windows account has access to the database.
- If the application does not start, check that the required packages have been installed.
- Do not share your `.env` file because it contains your application's secret settings.

