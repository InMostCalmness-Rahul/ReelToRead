# ReelToRead

A mobile-first reading companion for the Sarvam Year-End Hackathon (Dec 25–30, 2026), track **Read More Books**. Read a short story scene, answer a character’s in-app call with a theory, then share it to unlock the next scene.

## Features

- Google OAuth, email magic links, and anonymous guest sign-in. Guests can link Google or email later without changing their Supabase user or losing saved progress.
- A scene reader with listen and translation actions, plus EN, HI, and BN language preferences.
- An in-app character call with microphone recording, speech transcription, a character reply, and share-to-unlock progression.
- A private theory journal and preferred language/call time settings.
- The scheduled call screen is checked only while the app is open. This app does not make phone calls or send push notifications.
- Story scene content lives in `src/data/the-hungry-stones.json`. The public-domain text is intentionally blank for the project owner to add.
- Audio is processed in memory for transcription and is not stored.

## Sarvam products used

- **Token Factory** chat completions with `sarvam-105b` for character replies.
- **Saaras** `saaras:v4` for speech-to-text.
- **Bulbul** `bulbul:v3` for spoken story and character text.
- **Mayura** `mayura:v1` for translation.

Sarvam calls run only in authenticated Next.js route handlers. The handlers check the Supabase session, enforce per-user and per-IP limits using the Postgres rate-limit RPC, and read `SARVAM_API_KEY` only on the server.

## Local setup

1. Install Node.js 20.9 or newer and npm.
2. Install dependencies and start the app:

   ```bash
   npm install
   npm run dev
   ```

3. Copy `.env.example` to `.env.local` and set:

   - `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` from your Supabase project.
   - `SUPABASE_SERVICE_ROLE_KEY` for server-only rate-limit RPC calls. Never use this key in browser code.
   - `SARVAM_API_KEY` from Sarvam. It is only read by server routes.
   - `SARVAM_CHAT_COMPLETIONS_URL` is optional and defaults to `https://api.sarvam.ai/v2/chat/completions`.

   `.env.local` is ignored by Git. Only the Supabase URL and anon/publishable key are exposed to the browser.

4. In Supabase, enable anonymous sign-ins, Google OAuth, and email OTP as desired. Add your local and deployed `/auth/callback` URLs to the allowed redirect URLs.
5. Apply `supabase/migrations/202612250001_initial_schema.sql` in the Supabase SQL Editor. It creates the required tables, own-row RLS policies, new-user profile trigger, and private rate-limit RPC.
6. Configure the Sarvam key and model API access in your deployment environment.

If Supabase credentials are absent, **Try as guest** opens a local demo whose theories and progress stay in that browser. Supabase-backed authentication and Sarvam features require the environment variables above.

## Deploy to Vercel

Import the repository into Vercel, configure the same environment variables for the desired deployment environments, and deploy. Apply the Supabase migration and configure Supabase Auth redirect URLs for the deployed domain before testing sign-in. Vercel environment changes require a new deployment.

## Checks

```bash
npm run lint
npm run build
```
