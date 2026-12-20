
# AgriChain — Blockchain-Based Supply Chain Transparency for Agricultural Produce

A complete, runnable full-stack project that tracks a batch of agricultural produce from the
farmer to the consumer. Every stage update is written as a real transaction to a Solidity smart
contract on a local Hardhat blockchain, while MongoDB stores the full business records. Consumers
can scan a QR code (or type a Produce ID) and verify the entire journey without an account.

The project was built for traceble single journey and includes a seeded demo, seven role dashboards,
QR labels, a public verification page, 76 automated API checks and 7 smart-contract tests.

---

## Table of contents

1. [What the system does](#1-what-the-system-does)
2. [Roles and permissions](#2-roles-and-permissions)
3. [Technology stack](#3-technology-stack)
4. [Architecture](#4-architecture)
5. [Project structure](#5-project-structure)
6. [Prerequisites](#6-prerequisites)
7. [Quick start (Ubuntu/Linux)](#7-quick-start-ubuntulinux)
8. [Demo accounts](#8-demo-accounts)
9. [Demo data and guided walkthrough](#9-demo-data-and-guided-walkthrough)
10. [QR code workflow](#10-qr-code-workflow)
11. [Smart contract and verification](#11-smart-contract-and-verification)
12. [API reference](#12-api-reference)
13. [Configuration](#13-configuration)
14. [Testing](#14-testing)
15. [Troubleshooting](#15-troubleshooting)
16. [MetaMask](#16-metamask)
17. [Security notes and limitations](#17-security-notes-and-limitations)
18. [Review 2 checklist](#18-review-2-checklist)

---

## 1. What the system does

A produce batch receives a unique ID such as `AGRI-2026-KA2FDL` when the farmer registers it.
Each subsequent participant appends a stage event:

```
Farmer  →  Collection centre  →  Transporter  →  Warehouse  →  Distributor  →  Retailer  →  Consumer
REGISTERED   COLLECTED          IN_TRANSIT       STORED        DISTRIBUTED      RETAILED      PURCHASED
```

Consumers scan the QR label (or enter the Produce ID), verify the complete journey, and can place a
demo purchase directly from the public tracking page. Each purchase appends a `PURCHASED` event with
the sale quantity and retail price; buyer contact details stay off-chain and never appear in public
responses.

For every stage the system:

- records quantities, location, organisation, remarks and stage-specific details (vehicle,
  temperature, humidity, shop, etc.) in **MongoDB**;
- computes a `keccak256` hash of the full database record;
- sends a real transaction to the **SupplyChain** smart contract containing the compact event,
  the record hash, and the previous event hash (an append-only hash chain);
- stores the transaction hash, block number and confirmation status back in MongoDB;
- shows a `PENDING → CONFIRMED` badge (and a retry path if a transaction fails).

The **public tracking page** recomputes every hash from MongoDB, compares it with the chain,
validates the hash chain, and displays a green “Blockchain verified” result — or a clear failure
reason if any stored record was altered. No emails, phone numbers or internal notes are shown
publicly.

Quantity losses are recorded at every stage and displayed as discrepancies. The main demo journey
follows the classic **1000 kg → 980 → 975 → 970 → 965 kg** example.

---

## 2. Roles and permissions

| Role | Dashboard | Can do |
| --- | --- | --- |
| **Admin** | `/admin` | View the whole network, all users, all events and transactions; retry failed chain writes; activate/suspend users |
| **Farmer** | `/farmer` | Register produce batches; view own batches, history and QR labels |
| **Collection centre** | `/collection` | Record the `COLLECTED` stage with received quantity and quality |
| **Transporter** | `/transporter` | Dispatch a shipment (`IN_TRANSIT`) and record delivery |
| **Warehouse** | `/warehouse` | Record `STORED` with warehouse, temperature, humidity and received quantity |
| **Distributor** | `/distributor` | Record `DISTRIBUTED` and transfer custody of the batch |
| **Retailer** | `/retailer` | Record `RETAILED` with shop details |
| **Consumer** | `/track` (public) | Verify a batch by Produce ID or QR code — no login required |

Role permissions are enforced twice:

1. **Application level** — JWT authentication plus role middleware on every API route; the
   service layer also validates the stage transition order.
2. **Smart-contract level** — only addresses holding `RECORDER` may write; the contract rejects
   duplicate batches, unknown batches, zero hashes and unauthorized writers.

Self-registration is allowed for the six operational roles (`farmer` … `retailer`). The `admin`
role is created only by the seed script.

---

## 3. Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | Plain HTML5, CSS3, vanilla JavaScript (no React), Bootstrap 5 and Bootstrap Icons vendored locally |
| API | Node.js + Express, JWT (`jsonwebtoken`), bcrypt, express-validator, helmet, CORS, rate limiting |
| Database | MongoDB with Mongoose (local MongoDB **or** automatic embedded MongoDB) |
| Blockchain | Solidity `^0.8.24`, Hardhat, Ethers.js v6 |
| QR | `qrcode` (PNG generation on the server), `html5-qrcode` (camera scanning in the browser) |
| Tests | Custom HTTP smoke suite (76 checks) and Hardhat/Chai contract tests (7 tests) |

Third-party browser assets are copied into `frontend/vendor/`, so the UI works without internet
access during a review.

---

## 4. Architecture

```
┌───────────────────────────── Browser (plain HTML/CSS/JS) ─────────────────────────────┐
│  Landing  Login/Register  Role dashboards (7)  Public tracking + QR scanner  Admin     │
└───────────────────────────────────┬───────────────────────────────────────────────────┘
                                    │ REST /api (JWT in Authorization header)
┌───────────────────────────────────▼───────────────────────────────────────────────────┐
│                         Express server  ·  http://localhost:3000                       │
│                                                                                       │
│  auth · users · products · supply-chain · blockchain · qr · dashboard · events ·      │
│  notifications · public                                                               │
│                                                                                       │
│  Services: supplyChainService · eventService · blockchainService · verificationService │
└───────────────┬───────────────────────────────────────────────┬───────────────────────┘
                │ Mongoose                                      │ Ethers.js (relayer wallet)
┌───────────────▼──────────────────────┐        ┌───────────────▼───────────────────────┐
│ MongoDB                              │        │ Hardhat node · http://127.0.0.1:8545  │
│ Users, Products, Events, Transports, │        │ Chain ID 31337                        │
│ Warehouses, Notifications            │        │ SupplyChain.sol                       │
│                                      │        │  • batch registry                     │
│ Full business record + recordHash +  │        │  • append-only events                 │
│ txHash + blockNumber + txStatus      │        │  • recordHash + prevHash chain        │
└──────────────────────────────────────┘        └───────────────────────────────────────┘
```

The Express server also serves the frontend, so QR codes point to
`http://localhost:3000/track/<PRODUCE_ID>` and there is no separate web server to configure.

**Why store data in both places?** A public blockchain is expensive and public. Detailed records
(phone numbers, transport notes, warehouse conditions) stay in MongoDB. The chain stores a compact
event and a hash of the detailed record, which is enough to prove that the database row has not
been edited. This is the standard “off-chain data, on-chain integrity” pattern.

---

## 5. Project structure

```
blockchain/                         Root project
├── package.json                    One-command scripts for the whole project
├── scripts/launcher.js             `npm run demo` — starts chain + deploy + seed + backend
├── README.md
├── .gitignore
│
├── blockchain/                     Hardhat workspace
│   ├── contracts/SupplyChain.sol   Smart contract
│   ├── scripts/deploy.js           Deploys and publishes ABI/address to the backend
│   ├── test/SupplyChain.test.js    7 contract tests
│   └── hardhat.config.js
│
├── backend/
│   ├── server.js                   Starts DB + Express
│   ├── app.js                      API mounting + static frontend + page routes
│   ├── config/                     env, db, generated contract.json
│   ├── models/                     User, Product, SupplyChainEvent, Transport, Warehouse, Notification
│   ├── middleware/                 auth, validation, errors, rate limiting
│   ├── services/                   business logic, blockchain, hashing, verification, QR
│   ├── controllers/ routes/        REST endpoints
│   ├── scripts/seed.js             Demo users + 8 batches with real chain transactions
│   ├── scripts/smoke-test.js       End-to-end HTTP test (76 checks)
│   └── .env.example
│
└── frontend/
    ├── index.html                  Landing page + live public stats
    ├── login.html register.html
    ├── admin.html                  Admin dashboard (7 workspaces)
    ├── farmer.html … retailer.html Seven role dashboards
    ├── track.html                  Public consumer verification page
    ├── dashboard.html              Redirects a signed-in user to their dashboard
    ├── 404.html
    ├── css/style.css               Complete design system
    ├── js/                         api, auth, ui, dash, dashboard, stages, per-role scripts
    └── vendor/                     Bootstrap, icons, html5-qrcode (offline)
```

---

## 6. Prerequisites

- **Ubuntu/Linux** (also works on macOS/Windows with equivalent commands)
- **Node.js 18 or newer** and npm (tested on Node 22)
- **No MongoDB installation is required.** If nothing is listening on
  `mongodb://127.0.0.1:27017`, the backend automatically starts a real MongoDB engine through
  `mongodb-memory-server` and stores its files in `backend/.data/mongodb`.
- The first embedded-MongoDB start downloads a MongoDB binary (about 100 MB) into
  `backend/.cache/mongodb-binaries`. This needs internet access **once**; later runs are offline.
  Alternatively, install MongoDB Community Server and keep it running on port 27017.
- The first `npm run deploy` also downloads the Solidity compiler (`solc 0.8.24`) once. After
  that, compiling and testing work offline.

Ports used: **3000** (web app + API) and **8545** (Hardhat node).

---

## 7. Quick start (Ubuntu/Linux)

### Recommended: one command

After installing dependencies once, the launcher handles the whole startup order in a **single
terminal** (chain → deploy → seed → backend):

```bash
npm run install:all   # only on the first run
npm run demo
```

Open **http://localhost:3000**. Press `Ctrl+C` to stop everything. The launcher always redeploys
the contract and rebuilds the demo data, so it is ideal for a clean review — just copy the fresh
tracking URL it prints.

If you already have a backend running on port 3000, stop it first (`Ctrl+C` in its terminal).

### Manual setup (two terminals)

Run the commands from the project root (`blockchain/`). Use **two terminals**.

### Step 1 — Install dependencies (once)

```bash
npm run install:all
```

This installs the Hardhat workspace, the backend and the frontend tooling.
The browser libraries are already vendored. If `frontend/vendor/` is ever deleted, rebuild it with:

```bash
npm --prefix frontend run vendor
```

### Step 2 — Terminal 1: start the blockchain

```bash
npm run chain
```

Keep this terminal running. It prints the local RPC URL (`http://127.0.0.1:8545`), chain ID
`31337` and 20 funded test accounts. The first start creates `blockchain/artifacts/` and
`blockchain/cache/`.

### Step 3 — Terminal 2: deploy the contract

```bash
npm run deploy
```

This compiles `SupplyChain.sol`, deploys it, grants the `RECORDER` role to the backend relayer, and
writes the address + ABI to `backend/config/contract.json`. A successful run prints:

```
Contract : 0x5FbDB2315678afecb367f032d93F642f64180aa3
Tx hash  : 0x...
Block    : 1
Granting RECORDER role to relayer 0x7099...79C8 ...
Published ABI/address -> .../backend/config/contract.json
```

The address is deterministic on a fresh Hardhat node, but always use the address printed by your
own deployment.

### Step 4 — Seed the demo (before starting the server)

```bash
npm run seed
```

Creates 8 users and 8 produce batches and records **32 real on-chain events**. It prints the demo
password, the account list and the public URL of the complete 1000 → 965 kg journey, for example:

```
Full journey demo QR target:
http://localhost:3000/track/AGRI-2026-XXXXXX
```

> **Important:** the seed script and the running server cannot use the embedded MongoDB at the
> same time (MongoDB takes an exclusive lock on its data directory). Run `seed` **before**
> `npm start`. If you use a real MongoDB server, this restriction does not apply.

### Step 5 — Start the application

```bash
npm start
```

Open **http://localhost:3000**. The server prints its health information:

```
App        : http://localhost:3000
API        : http://localhost:3000/api
Health     : http://localhost:3000/api/health
Database   : connected
[blockchain] Connected to chain 31337 at block ...
```

Check health at any time:

```bash
curl http://localhost:3000/api/health
```

### Stopping and restarting later

```bash
# stop the backend with Ctrl+C, leave the chain running if you like
npm start
```

The embedded database persists in `backend/.data/mongodb`, so your data survives a normal restart.

### Rebuilding the demo data

The blockchain is append-only, so the seed generates **fresh random Produce IDs** on every reseed
rather than trying to overwrite old batches.

```bash
# 1. Stop the backend with Ctrl+C (the embedded DB must be released)
# 2. Rebuild the demo data (chain and deployed contract keep running)
npm run seed:reset
# 3. Start the backend again
npm start
```

### Full clean reset (fresh chain + fresh database)

Use this if you want to demonstrate the deployment from scratch:

```bash
# Stop the backend and the Hardhat node (Ctrl+C in both terminals)

rm -rf backend/.data \
       backend/config/contract.json \
       blockchain/artifacts \
       blockchain/cache \
       blockchain/deployments

npm run chain          # Terminal 1
npm run deploy         # Terminal 2
npm run seed           # Terminal 2, before starting the server
npm start              # Terminal 2
```

`backend/.cache/mongodb-binaries` can be kept to avoid re-downloading MongoDB.

---

## 8. Demo accounts

All demo accounts use the password **`Demo@123`**.

| Role | Email | Organisation |
| --- | --- | --- |
| Admin | `admin@agrichain.local` | AgriChain Authority |
| Farmer | `farmer@agrichain.local` | Patil Farms, Nashik |
| Farmer (second) | `farmer2@agrichain.local` | Deshmukh Organic Farm, Satara |
| Collection centre | `collection@agrichain.local` | Nashik Agri Collection Center |
| Transporter | `transporter@agrichain.local` | Vijay Roadways |
| Warehouse | `warehouse@agrichain.local` | GreenStore Cold Warehouse |
| Distributor | `distributor@agrichain.local` | FreshRoute Distributors |
| Retailer | `retailer@agrichain.local` | Green Basket Retail |

You can also create a new account at `/register` (farmer through retailer roles only).

---

## 9. Demo data and guided walkthrough

The seed creates eight batches at different stages, so every dashboard has something to show:

| Batch | Stage | Quantity journey |
| --- | --- | --- |
| Basmati Rice Paddy | `RETAILED` (complete) | 1000 → 980 → 975 → 970 → 965 kg |
| Sharbati Wheat | `REGISTERED` | 1200 kg (ready for collection) |
| Bhagwa Pomegranates | `REGISTERED` | 700 kg (ready for collection) |
| Desi Tomatoes | `COLLECTED` | 960 → 940 kg |
| Red Onions | `STORED` | 1500 → 1480 → 1480 → 1475 → 1465 kg |
| Thompson Seedless Grapes | `DISTRIBUTED` | 800 → 790 → 790 → 785 → 782 → 780 kg |
| Alphonso Mangoes | `RETAILED` | 500 → 495 → 495 → 492 → 490 → 488 → 485 kg |
| Robusta Bananas | `IN_TRANSIT` | 600 → 595 → 595 kg |

The exact Produce IDs are random and printed by the seed (and visible in the farmer dashboard).

### Suggested live demo (10–12 minutes)

1. **Landing page** (`/`) — live statistics are read from MongoDB and the chain status indicator
   shows the connected contract and current block.
2. **Public tracking** — open the URL printed by the seed (or a QR label from a dashboard). Show:
   - stage progress and timeline,
   - the quantity trail with per-stage losses,
   - the green **Blockchain verified** panel with event root hash, transaction count and contract
     address,
   - price per kg and total batch value, plus the **Buy this produce** card,
   - the absence of private contact data.
3. **Farmer login** → `/farmer`:
   - show the batch table, quantity differences and QR label modal,
   - register a new batch (the modal explains that a real chain transaction will be created).
4. **Collection login** → record collection for the new batch.
5. **Transporter** → dispatch, then deliver. The dashboard shows the active shipment and delivery
   form.
6. **Warehouse** → record storage (received quantity, temperature, humidity).
7. **Distributor** → distribute and transfer custody.
8. **Retailer** → record retail receipt and make the batch available to consumers.
9. **Admin** → show the network overview, full ledger with transaction hashes, users, transports,
   storage records and the retry actions for any failed chain write.
10. **Consumer** → reopen the public page, place a demo purchase from the **Buy this produce** card,
    show the confirmation modal with order number and transaction hash, then re-verify: the
    `PURCHASED` event appears at the end of the timeline and verification stays green.

Every stage form shows a confirmation dialog with the note that the record is appended to the
blockchain and cannot be edited or deleted.

### Quantity discrepancies

- Each stage event stores `previousQuantity`, `updatedQuantity` and `quantityDelta`.
- Deltas are displayed in the public quantity trail, the details modal and the dashboards.
- The initial quantity is immutable; the current quantity always equals the latest confirmed
  event.
- Example: 1000 kg registered, 20 kg of husk/stones/moisture removed at collection (980), 5 kg
  spillage during unloading (975), 5 kg weighbridge shortfall at the warehouse (970), and a 5 kg
  quality-test deduction at retail (965).

---

## 10. QR code workflow

Every batch has a QR label available from the dashboards (details modal → **QR label**) and from
the API.

- The QR payload is the public URL `PUBLIC_BASE_URL/track/<PRODUCE_ID>`.
- The image is generated on the server as a PNG (`GET /api/qr/<PRODUCE_ID>`).
- The consumer page supports:
  - **camera scanning** with `html5-qrcode` (button on `/track`),
  - **manual entry** of a Produce ID,
  - direct navigation from the QR URL.

### Testing QR codes

1. Log in as farmer (or admin) and open a batch → **QR label** → scan the image with a phone
   camera, or click **Public verification page** to open it on the same machine.
2. On the public page, click **Scan QR code** and allow camera access. The in-page camera scanner
   works on `http://localhost:3000` (localhost is a secure context in browsers).
3. To scan with a phone over Wi-Fi, set `PUBLIC_BASE_URL` to your computer’s LAN address, restart
   the backend, and regenerate the QR:

   ```bash
   # backend/.env
   PUBLIC_BASE_URL=http://192.168.1.25:3000
   ```

   The phone’s native camera app can open the QR URL. Browsers usually block in-page camera access
   on plain HTTP LAN addresses (only `localhost` or HTTPS is treated as secure), so use manual
   entry or HTTPS if the built-in scanner is unavailable.

### QR API

```bash
# PNG image (default)
curl -o label.png http://localhost:3000/api/qr/AGRI-2026-XXXXXX

# Force download with a filename
curl -OJ "http://localhost:3000/api/qr/AGRI-2026-XXXXXX?download=1"

# JSON with data URL and tracking URL
curl "http://localhost:3000/api/qr/AGRI-2026-XXXXXX?format=json"
```

---

## 11. Smart contract and verification

`blockchain/contracts/SupplyChain.sol` stores, for each Produce ID:

- the producer, current owner and registration time;
- an append-only array of events: stage, event type, quantity in grams, location, responsible
  actor, record hash, previous hash, timestamp and block number;
- the last hash and event count;
- a `RECORDER` allow-list managed by the contract owner.

Key functions:

| Function | Purpose |
| --- | --- |
| `registerBatch(produceId, quantityGrams, location, actor, initialOwner, recordHash)` | Creates the batch and its genesis event |
| `recordEvent(produceId, stage, eventType, quantityGrams, location, actor, newOwner, recordHash)` | Appends a stage event and links it with `prevHash` |
| `getBatch`, `getEvent`, `getHistory`, `getEventCount` | Read helpers used by the backend |
| `verifyChain(produceId)` | Recomputes the on-chain hash chain |
| `verifyRecord(produceId, index, expectedHash)` | Compares a supplied hash with the stored one |
| `grantRecorder`, `revokeRecorder` | Access control for writers |

The backend relayer (`RELAYER_PRIVATE_KEY`, Hardhat account #1 by default) signs transactions
after the Express API has authenticated the user and checked the stage role. The responsible
participant’s wallet is stored in the event’s `actor` field, so the chain still names the party
responsible for each step even though a single relayer submits the transaction.

### What “verified” means

`verificationService.js` performs these checks:

1. Recompute `keccak256` of the canonical MongoDB event payload and compare it with the stored
   `recordHash`.
2. Compare that hash with the hash at the same index on-chain.
3. Recompute and validate the `prevHash` chain for all confirmed events.
4. Confirm the chain’s event count equals the confirmed database event count.
5. Confirm the batch’s genesis quantity, current quantity, current stage and registration
   transaction hash match the anchored events.

The result is `VERIFIED` only when every check passes. Tampering with a quantity, location or any
other hashed field in MongoDB makes the recomputed hash differ from the chain and the public page
reports a failure. Because the chain is append-only, earlier events cannot be rewritten.

Transaction status is tracked as `PENDING`, `CONFIRMED` or `FAILED`. Retry endpoints are available
if the Hardhat node is temporarily unavailable:

- `POST /api/blockchain/register` (farmer/admin)
- `POST /api/blockchain/record-event` (admin)

---

## 12. API reference

All API responses use the envelope `{ "success": true, "data": ... }` or
`{ "success": false, "message": "...", "code": "..." }`.
Authenticated requests need `Authorization: Bearer <JWT>`.

### Public

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/api/health` | Server, MongoDB and blockchain health |
| GET | `/api/public/stats` | Landing-page statistics |
| GET | `/api/public/featured` | Featured completed batch |
| GET | `/api/products/track/:produceId` | Public tracked product, events and quantity trail |
| POST | `/api/purchases` | Place a demo consumer order; anchors a `PURCHASED` event |
| GET | `/api/purchases/:orderNumber` | Public order confirmation (no buyer contact details) |
| GET | `/api/blockchain/verify/:produceId` | Hash-by-hash blockchain verification |
| GET | `/api/blockchain/status` | Chain ID, contract address, block number |
| GET | `/api/qr/:produceId` | QR PNG (`?download=1`, `?format=json`) |

### Authentication and users

| Method | Endpoint | Access |
| --- | --- | --- |
| POST | `/api/auth/register` | Public (roles: farmer … retailer) |
| POST | `/api/auth/login` | Public |
| GET | `/api/auth/profile` | Any signed-in user |
| GET | `/api/users` | Admin |
| GET | `/api/users/:id` | Signed-in user (own profile) or admin |
| PUT | `/api/users/profile` | Any signed-in user |
| PUT | `/api/users/:id` | Own profile or admin |
| PATCH | `/api/users/:id/status` | Admin |

### Products and supply-chain stages

| Method | Endpoint | Access |
| --- | --- | --- |
| POST | `/api/products` | Farmer |
| GET | `/api/products` | Any signed-in user (role-scoped) |
| GET | `/api/products/:id` | Signed-in user |
| GET | `/api/products/:id/history` | Signed-in user |
| POST | `/api/supply-chain/collection` | Collection/admin |
| POST | `/api/supply-chain/transport` | Transporter/admin |
| POST | `/api/supply-chain/transport/deliver` | Transporter/admin |
| POST | `/api/supply-chain/warehouse` | Warehouse/admin |
| POST | `/api/supply-chain/distribution` | Distributor/admin |
| POST | `/api/supply-chain/retail` | Retailer/admin |
| GET | `/api/supply-chain/transports` | Signed-in user |
| GET | `/api/supply-chain/transports/:produceId` | Signed-in user |
| GET | `/api/supply-chain/warehouses` | Signed-in user |

### Blockchain, dashboards, ledger and notifications

| Method | Endpoint | Access |
| --- | --- | --- |
| GET | `/api/blockchain/history/:produceId` | Signed-in user |
| POST | `/api/blockchain/register` | Farmer/admin (retry failed registration) |
| POST | `/api/blockchain/record-event` | Admin (retry failed stage event) |
| GET | `/api/dashboard/:role` | Matching role or admin |
| GET | `/api/events` | Admin |
| GET | `/api/events/:id` | Admin |
| GET | `/api/notifications` | Signed-in user |
| PATCH | `/api/notifications/read-all` | Signed-in user |
| PATCH | `/api/notifications/:id/read` | Signed-in user |

### Example: record a collection stage

```bash
TOKEN=$(curl -s -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"collection@agrichain.local","password":"Demo@123"}' \
  | node -pe 'JSON.parse(require("fs").readFileSync(0)).data.token')

curl -X POST http://localhost:3000/api/supply-chain/collection \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{
    "produceId": "AGRI-2026-XXXXXX",
    "receivedQuantity": 980,
    "location": "Nashik Agri Collection Center",
    "quality": "Grade A",
    "remarks": "20 kg husk and moisture loss"
  }'
```

The response contains the updated product, the new event, its `recordHash`, `txHash`, block number
and `txStatus: "CONFIRMED"`.

### Example: consumer purchase

Only batches that have reached the retail stage and are marked available can be purchased. The
price is always taken from the batch record, never from the request body.

```bash
curl -X POST http://localhost:3000/api/purchases \
  -H 'Content-Type: application/json' \
  -d '{
    "produceId": "AGRI-2026-XXXXXX",
    "quantityKg": 5,
    "buyerName": "Asha Buyer",
    "buyerEmail": "asha@example.com",
    "buyerPhone": "+91 99999 12345",
    "deliveryAddress": "Kothrud, Pune",
    "paymentMethod": "UPI"
  }'
```

The response contains `order.orderNumber`, `order.totalAmount` (quantity × retail price), the
updated remaining quantity, and the confirmed `PURCHASED` transaction hash. Buyer contact details
are stored only in the off-chain order collection and are never returned by a public endpoint.

---

## 13. Configuration

`backend/.env` is generated automatically on first run with a random JWT secret. The template is
`backend/.env.example`. Restart the backend after changing values.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | Express port |
| `NODE_ENV` | `development` | Environment |
| `PUBLIC_BASE_URL` | `http://localhost:3000` | Base URL encoded into QR codes |
| `CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Allowed browser origins |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/agrichain` | MongoDB connection string |
| `ALLOW_MEMORY_DB` | `true` | Start embedded MongoDB when the URI is unreachable |
| `MONGO_DB_PATH` | `./.data/mongodb` | Embedded MongoDB data directory |
| `JWT_SECRET` | auto-generated | JWT signing secret (32+ characters) |
| `JWT_EXPIRES_IN` | `7d` | Token lifetime |
| `BCRYPT_ROUNDS` | `10` | Password hashing cost |
| `BLOCKCHAIN_RPC_URL` | `http://127.0.0.1:8545` | Hardhat RPC endpoint |
| `BLOCKCHAIN_CHAIN_ID` | `31337` | Expected chain ID |
| `BLOCKCHAIN_TIMEOUT_MS` | `30000` | Transaction timeout |
| `RELAYER_PRIVATE_KEY` | Hardhat account #1 | Local-development signer — **never use on a real network** |
| `QR_SIZE` | `420` | QR PNG size in pixels |

The deployed contract address and ABI live in `backend/config/contract.json`, which is generated
by `npm run deploy` (and intentionally git-ignored because it is deployment-specific).

---

## 14. Testing

### 14.1 Full API smoke test — 93 checks

With the chain, deployed contract, seeded database and **backend running**:

```bash
npm run smoke-test
```

The script logs in as each role and performs a complete new journey (register → collect →
dispatch → deliver → store → distribute → retail → public verify), then tests a consumer purchase
and re-verifies the chain. It also checks authorization, quantity accounting, hash stability and
dashboards.

Expected final output:

```
RESULTS: 93 passed, 0 failed, 93 checks
```

It covers the 13 required scenarios:

| # | Scenario |
| --- | --- |
| 1 | Authentication for all demo roles and JWT protection |
| 2 | Produce registration and unique Produce ID generation |
| 3 | QR tracking URL and PNG generation |
| 4 | Collection stage with quantity/quality |
| 5 | Transport dispatch + delivery with vehicle details |
| 6 | Warehouse storage with conditions |
| 7 | Distribution with ownership transfer |
| 8 | Retail receipt and consumer availability |
| 9 | Consumer tracking page data and privacy |
| 10 | Blockchain verification, hashes, transaction and block data |
| 11 | Role authorization (e.g. collection cannot act as retailer) |
| 12 | Quantity traceability and per-stage discrepancies |
| 13 | Append-only history retention (hashes/tx hashes never change) |
| 14 | Consumer purchase, amount calculation, public privacy and post-purchase verification |

### 14.2 Smart-contract tests — 7 tests

```bash
npm run test:contract
```

Expected:

```
7 passing
```

These tests cover recorder roles, batch registration, duplicate IDs, immutable append + `prevHash`
linking, ownership transfer, unauthorized writers and zero-hash rejection.

### 14.3 Manual browser checks

The UI was validated in Firefox against every page:

- Landing page stats, live activity, chain indicator and responsive layout.
- Public tracking page: product, stage progress, timeline, quantity trail, QR image, verified panel,
  no private data, unknown-ID error state, mobile layout.
- Real login form → farmer dashboard → `/dashboard` redirect.
- All seven dashboards load their panels, tables, stage-form modals, details/history modals and QR
  modals without error toasts.
- Admin workspaces (overview, batches, ledger, users, transports, storage, network).
- 404 page and its Produce ID lookup.

### 14.4 Quick health check

```bash
curl http://localhost:3000/api/health
curl http://localhost:3000/api/public/stats
```

Both should return `"success": true`; health should report `"database":"connected"` and
`"blockchain":{"connected":true,...}`.

---

## 15. Troubleshooting

**`EADDRINUSE: address already in use :::3000`**

```bash
lsof -i :3000
kill <PID>
```

**Health shows `"blockchain": {"connected": false}`**

The Hardhat node is not running or the contract was deployed on a different node. Start
`npm run chain`, then run `npm run deploy` again. The contract address is read from
`backend/config/contract.json`.

**Seed fails with a MongoDB lock / “Unable to start mongod”**

The embedded MongoDB data directory is already in use by the backend. Stop the backend with
Ctrl+C, run `npm run seed:reset`, then `npm start`. Only one process can use
`backend/.data/mongodb` at a time. Alternatively run a real MongoDB server and leave
`MONGODB_URI` pointed at it.

**“Contract not deployed” or missing `contract.json`**

```bash
npm run deploy
```

**Transactions fail with a nonce error after restarting Hardhat**

Restarting the Hardhat node resets the chain and nonces. Restart the backend, then rebuild the
demo data (`npm run seed:reset` after stopping the backend) so MongoDB matches the new chain.

**Everything verifies as failed after a chain restart**

Old MongoDB events point to blocks that no longer exist. Do a full clean reset (see
[Quick start](#7-quick-start-ubuntulinux)) or at least restart the chain, redeploy and reseed.

**QR camera scanner does not open**

Browsers require a secure context for camera access. Use `http://localhost:3000` on the same
machine, or serve over HTTPS. On a phone over plain HTTP LAN, scan the QR with the phone’s native
camera app and use manual Produce ID entry instead.

**Port 8545 already in use**

Another Hardhat node is running. Stop it or change `BLOCKCHAIN_RPC_URL` in `backend/.env` and the
Hardhat config together (the default setup expects 8545).

**Resetting only the database**

Stop the backend, delete `backend/.data/mongodb`, then start the backend and run `npm run seed`
(with the chain running and the contract deployed). Deleting the data directory is irreversible.

---

## 16. MetaMask

MetaMask is **optional** and is used as a wallet identity label, not as the transaction signer:

- In a dashboard, open the account menu → **Wallet & MetaMask**.
- If MetaMask is installed, the app requests `eth_requestAccounts` and pre-fills the connected
  address; otherwise you can paste any valid Ethereum address.
- The saved wallet is shown in profile and stored with the participant, while the configured
  backend relayer signs the actual transactions for this local demo.

To add the local Hardhat network to MetaMask:

| Setting | Value |
| --- | --- |
| Network name | Hardhat Localhost |
| RPC URL | `http://127.0.0.1:8545` |
| Chain ID | `31337` |
| Currency symbol | ETH |

The Hardhat node prints the test account private keys. These are publicly known development keys
and must never be used with real funds.

---

## 17. Security notes and limitations

**Implemented safeguards**

- Passwords are hashed with bcrypt; JWT tokens expire after 7 days.
- Every API route is protected by authentication and role middleware; the service layer validates
  stage order and quantity rules.
- Helmet, CORS allow-list, request size limits and login/registration rate limiting
  (successful logins do not count toward the login limit).
- The contract enforces the `RECORDER` role and rejects invalid writes.
- Public tracking exposes only supply-chain data — no emails, phones, wallet addresses or internal
  remarks.
- Blockchain writes are idempotent at the application level: a failed write is stored as `FAILED`
  and can be retried without duplicating a confirmed event.

**Deliberate demo limitations**

- The consumer purchase is a demo checkout: it creates an on-chain sale record and an off-chain
  order, but no payment gateway is integrated and no money is charged.
- The chain is a local Hardhat development network, not a public/permissioned production chain.
  Chain state is lost when the node is restarted.
- A single backend relayer signs all transactions. The responsible party is recorded in the event
  `actor` field, but the relayer is the on-chain sender. A production system would use per-user
  signing, gas management, or an account-abstraction/meta-transaction design.
- The embedded MongoDB fallback is ideal for a self-contained college demo; a production
  deployment should use a managed/replicated MongoDB cluster.
- The application performs hash comparison for verification; it does not scan the entire chain
  from genesis for every request.
- There is no file upload for produce images; the UI uses icons and batch metadata.
- Email/SMS notifications are represented as in-app notifications only.

**Possible future work**

- Public testnet deployment (Sepolia) with verified contract source.
- Consumer QR scan history and recall alerts.
- IoT temperature/humidity feeds signed directly by devices.
- Multi-signature custody transfers and per-organisation wallets.
- Analytics for loss hot-spots across routes and warehouses.

---

## 18. Review 2 checklist

Use this sequence for the demonstration:

- [ ] `npm run demo` printed **8 users / 8 batches / 32 confirmed events** and a tracking URL.
- [ ] `/api/health` shows database and blockchain connected.
- [ ] Landing page shows live stats and the chain indicator.
- [ ] Public tracking page shows the full 1000 → 965 kg trail, stage prices and **Blockchain verified**.
- [ ] Each of the seven role dashboards opens with data and a working stage form.
- [ ] A new journey can be recorded live, producing new transaction hashes.
- [ ] Admin ledger shows transaction hashes and block numbers.
- [ ] QR label opens/scans to the public page.
- [ ] Consumer **Buy this produce** card places a demo order and shows the on-chain receipt.
- [ ] `npm run smoke-test` → **93 passed, 0 failed**.
- [ ] `npm run test:contract` → **7 passing**.

---

**Project title:** Blockchain-Based Supply Chain Transparency for Agricultural Produce
**Stack:** Node.js · Express · MongoDB · Solidity · Hardhat · Ethers.js · Bootstrap 5>
# AGRI_CHAIN
