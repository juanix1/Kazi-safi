# Kazi Safi

**Kazi safi, pesa salama.**

Kazi Safi is a digital marketplace connecting clients with skilled fundis in Kenya.

Our goal is to make finding skilled service providers, requesting quotations, communicating and tracking work easier and more transparent.

## Features

### Clients
- Account registration and login.
- Discover skilled fundis.
- Post projects and receive quotations.
- Communicate with fundis.
- Track project progress.
- Review completed work.

### Fundis
- Create professional profiles.
- Showcase previous work through photos.
- Browse available projects.
- Submit quotations.
- Update project progress.
- Communicate with clients.

### Administration
- Verify fundi profiles.
- Manage disputes.
- Monitor project milestones.
- Review platform activity.

### Other Features
- English and Kiswahili.
- Dark mode.
- Photo uploads.
- Client, fundi and administrator roles.
- 30% / 40% / 30% milestone workflow.

## Technology

- HTML5
- CSS3
- JavaScript
- Supabase Authentication
- Supabase Database
- Supabase Storage
- Node.js and Express (backend scaffold)
- MongoDB (backend scaffold)

## Installation

Kazi Safi is currently connected to an existing Supabase project. Its database schema, Row Level Security policies, Data API permissions, photo buckets and Realtime chat publication have been installed.

1. Clone this repository:

   `git clone https://github.com/juanix1/Kazi-safi.git`

2. Open the project directory:

   `cd Kazi-safi`

3. The browser configuration is already in `config.js`. It contains only the Supabase Project URL and a public publishable key.

4. Start a local server:

   `python -m http.server 8080`

5. Open `http://localhost:8080` in your browser.

See [backend/SETUP.md](backend/SETUP.md) for authentication and administrator setup. Do not rerun `backend/schema.sql` against the already configured live project.

## Project Structure

- `index.html` - Website interface.
- `app.js` - Main application logic.
- `config.js` - Supabase configuration.
- `backend/schema.sql` - Database schema.
- `backend/SETUP.md` - Setup instructions.
- `server.js` - Express backend scaffold.

## Payment Safety

Payments are currently in test/demo mode. No real customer funds are held or transferred.

A licensed payment provider and appropriate legal and security reviews are required before real-money transactions are introduced.

Never publish private credentials, database passwords, service-role keys or `.env` files.

## Development Status

Kazi Safi is an active development project. Further work includes deployment, testing, improved marketplace features and payment-provider integration.

## Author

**Julius Othiambo**

GitHub: https://github.com/juanix1

---

*Kazi Safi — connecting clients with skilled fundis.*
