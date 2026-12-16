# KrishiHaat — Backend API

**Farm-to-Home Harvest Pre-Order Platform** (Assignment-10_CAT_0008).

## Purpose
KrishiHaat connects verified farmer cooperatives (Operators) directly with buyers across Bangladesh, eliminating middlemen through pre-orders, atomic inventory protection, and SSLCommerz online payments.

## Live URLs
- **Client Live URL:** `https://krishihaat.vercel.app` *(update after Vercel deploy)*
- **Server Live URL:** `https://assignement-10-server.onrender.com` *(update after Render deploy)*

## Test Credentials (Seeded via `npm run seed`)
- **Admin:** `admin@krishihaat.com` / `Admin123`
- **Verified Operator 1:** `barind@krishihaat.com` / `Operator123`
- **Verified Operator 2:** `sylhet@krishihaat.com` / `Operator123`
- **Unverified Operator:** `pending@krishihaat.com` / `Operator123`
- **Buyer (User):** `mahi@krishihaat.com` / `Buyer123`

## Key Features
- Modular Express + Mongoose architecture (`modules/crop`, `batch`, `order`, `payment`, `ai`, `admin`, `operator`, `profile`)
- BetterAuth with MongoDB Adapter + JWT Bearer role verification (`verifyToken`, `verifyUser`, `verifyOperator`, `verifyAdmin`)
- Server-side search, filter, sort, and 9-per-page pagination on harvest batches
- SSLCommerz payment initialization, validation, and atomic `findOneAndUpdate` overselling protection
- **AI Harvest Assistant (`POST /api/ai/assist`)** powered by Google Gemini with live MongoDB batch context and graceful fallback
- MongoDB aggregation pipelines for Operator and Admin revenue/category analytics

## NPM Packages Used
- `express`, `mongoose`, `better-auth`, `jsonwebtoken`, `cors`, `dotenv`, `mongodb`

## Local Setup
```bash
cp .env.example .env
npm install
npm run seed
npm run dev
```
