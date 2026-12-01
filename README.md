# LearnDO

LearnDO is a college productivity app for managing tasks, class schedules, and group work. It also includes a Focus Timer, Study Mood check-ins, rewards, and profile customization. This repository copy is based on the accepted VER-062 defense build, including the move of reward details to **Settings → Rewards**.

## Where to start

| Folder | What you'll find |
| --- | --- |
| `mobile/src/app/` | Expo Router routes, including the signed-in tabs. |
| `mobile/src/features/` | React Native screens, reusable components, and clients that call the API. |
| `mobile/android/`, `mobile/modules/`, `mobile/assets/` | Native Android code, the OCR and attachment modules, and app artwork and audio. |
| `backend/LearnDO.Api/` | ASP.NET Core API. Start in `Program.cs`, then follow the route handlers into `Authentication/` or `Productivity/`. |
| `backend/LearnDO.Api/Models/`, `backend/LearnDO.Api/Migrations/` | The data model and EF Core migrations for MySQL. |
| `mobile/tests/`, `backend/LearnDO.Api.Tests/` | Frontend tests and backend tests with synthetic fixtures. |
| `ops/discovery/`, `config/`, `scripts/` | Windows discovery source, safe configuration examples, and local verification. |

The [Source Code Guide](docs/LearnDO_SOURCE_CODE_GUIDE.md) traces features from the phone screen through the API to data storage.

## Prerequisites

- Node.js 22.13 or newer and npm for the mobile app.
- The .NET 10 SDK and EF Core CLI 9.x for the backend and migrations.
- A local MySQL 8 instance for API work. Use a separate `learndo_study` database and a local account that has access only to that database.
- JDK 21 and the Android SDK if you want to work on native Android. TypeScript checks and frontend tests only need Node.js.

## Explore the mobile app

From the repository root, run the following in PowerShell.

```powershell
cd mobile
npm ci
npm run typecheck
npm test
npm start
```

The default Expo preview uses local demo screens. A compatible Expo Go client can run that preview. The authenticated screens and custom Android modules are best studied through the source and tests until you set up your own native build and backend trust.

## Start the local backend

Create an empty `learndo_study` database and a local user in MySQL. Start from the [example configuration](config/Backend.Local.example.json). Set the connection value on your machine with .NET user secrets or a process-only environment variable. Keep authentication and email disabled for the local health check.

Run these commands from the repository root. `Production` selects the ordinary API build in this project. The commands target the local study database you configure.

```powershell
$project = 'backend/LearnDO.Api/LearnDO.Api.csproj'
$env:LearnDOBuildProfile = 'Production'
dotnet restore $project --locked-mode
dotnet build $project --no-restore

# Generate the schema script, then import it into your empty local study database.
$env:LEARNDO_OFFLINE_SCHEMA_MODEL = '1'
$extensionsPath = Join-Path (Get-Location).Path '.artifacts/obj/LearnDO.Api/Production'
dotnet ef migrations script --project $project --msbuildprojectextensionspath $extensionsPath --no-build --output ./learndo-study-schema.sql
Remove-Item Env:LEARNDO_OFFLINE_SCHEMA_MODEL

# Use the connection string for your local study database.
$env:ConnectionStrings__DefaultConnection = Read-Host 'Local MySQL connection string' -MaskInput
$env:ASPNETCORE_ENVIRONMENT = 'Development'
dotnet run --project $project --no-launch-profile -- --urls http://127.0.0.1:5188
```

Open `http://127.0.0.1:5188/api/health` to check the API and `http://127.0.0.1:5188/api/health/db` to check MySQL. Clearing the environment variable or closing the shell removes the process-scoped connection setting.

To compile or run the backend test project on its own, use the following command. Tests that require MySQL skip unless you configure the isolated test connection described in [Sharing and local test notes](docs/SHARING_NOTES.md).

```powershell
dotnet run --project backend/LearnDO.Api.Tests/LearnDO.Api.Tests.csproj -p:LearnDOBuildProfile=Production
```

See [Sharing and local test notes](docs/SHARING_NOTES.md) for the differences from the defense deployment and the requirements for authenticated Android work.

