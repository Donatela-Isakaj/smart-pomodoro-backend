# Smart Pomodoro Tracker - Backend API

Cloudflare Worker API for Smart Pomodoro Tracker.

## Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Login to Cloudflare**
   ```bash
   npx wrangler login
   ```

3. **Create D1 Database**
   ```bash
   npx wrangler d1 create smart_pomodoro
   ```
   - Copy the `database_id` from the output

4. **Update `wrangler.toml`**
   - Replace `REPLACE_WITH_D1_ID` with your actual `database_id`

5. **Apply Database Schema**
   ```bash
   npx wrangler d1 execute smart_pomodoro --file=./schema.sql --remote
   ```

## Development

```bash
npm run dev
```

## Deployment

```bash
npm run deploy
```

The Worker will be available at `https://pomotimer.<your-subdomain>.workers.dev`

