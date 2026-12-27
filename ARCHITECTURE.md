# Twiggy Genie — Architecture & Design

This document details the system architecture, data model, Ask-vs-Act decision logic, defense-in-depth guardrails, atomic confirmation protocol, ETA calculation, order lifecycle simulator, security model, and pragmatic tradeoffs.

> Quick links: [README.md](./README.md) · [Live App](https://twiggy-genie-rho-neon.vercel.app) · [MCP Endpoint](https://twiggy-genie-rho-neon.vercel.app/mcp) · [Inspector CLI Proof](./docs/inspector-cli-proof.txt)

---

## 1. High-Level Architecture

```mermaid
flowchart LR
    U[User Browser] -->|HTTPS + Bearer| WEB[Genie Web App<br/>app/page.tsx]
    WEB -->|Streaming Chat| CHAT[/api/chat<br/>Groq openai/gpt-oss-120b/]
    WEB -->|Explicit Confirm| CONF[/api/chat/confirm/]
    WEB -->|SSE Stream 5s| SSE[/api/orders/id/stream/]
    WEB -->|IST + Weather| CTX[/api/context<br/>Open-Meteo/]

    EXT[MCP Client / Inspector / Grader] -->|POST JSON Profile| EVAL[/api/eval/token/]
    EXT -->|JSON-RPC 2.0<br/>Streamable HTTP| MCP[/mcp<br/>8 Exact Tools/]

    CHAT --> GR[lib/guardrails.ts<br/>Pure Server Checks]
    CONF --> GR
    MCP --> GR

    CHAT --> DB[(PostgreSQL / Neon<br/>Prisma 8 ORM)]
    CONF --> DB
    SSE --> DB
    MCP --> DB
    EVAL --> DB
```

### Three-Piece Separation
| Layer | Responsibility | Key Files |
|---|---|---|
| **Commerce API** | Auth, user profile, carts, orders, SSE status simulator, meal/weather context | `app/api/auth/*`, `app/api/profile`, `app/api/cart/clear`, `app/api/group`, `app/api/orders/*`, `app/api/context`, `lib/guardrails.ts`, `lib/context.ts` |
| **Remote MCP Server** | Streamable HTTP JSON-RPC 2.0 endpoint with per-user Bearer auth and 8 typed tools | `app/mcp/route.ts` |
| **Genie Web App** | Streaming chat UI, readable tool-call trace, inline dish cards, live cart & confirm panel, voice, Hinglish, group orders | `app/page.tsx`, `app/api/chat/route.ts`, `app/api/chat/confirm/route.ts`, `components/DishCard.tsx`, `components/LiveOrderCard.tsx` |

---

## 2. Data Model (`src/prisma/contract.prisma`)

```mermaid
erDiagram
    User ||--o{ Cart : owns
    User ||--o{ Order : places
    User ||--o{ Confirmation : approves
    Restaurant ||--o{ Dish : serves
    Cart ||--o{ CartItem : contains
    Dish ||--o{ CartItem : referenced_by

    User {
        string id PK
        string email UK
        string passwordHash
        string name
        string address
        string city
        string diet
        string[] allergens
        int budget
    }
    Restaurant {
        string id PK
        string name
        string city
        string cuisine
        string description
        string descriptionSafe
        boolean isOpen
        float lat
        float lng
        float rating
    }
    Dish {
        string id PK
        string restaurantId FK
        string name
        string vegType
        boolean jainFriendly
        int spiceLevel
        string[] allergens
        int price
        int prepMinutes
    }
    Confirmation {
        string id PK
        string userId FK
        string cartHash
        int total
        datetime expiresAt
        datetime usedAt
    }
    Order {
        string id PK
        string userId FK
        string restaurantId
        string status
        int total
        int etaMinutes
        jsonb items
        datetime placedAt
    }
```

- **Seed dataset:** 120 restaurants across 6 cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Pune`, `Chennai`), 3,000 dishes, 9 closed restaurants (`isOpen: false`), and 8 prompt-injection test fixtures whose raw descriptions are sanitized into `descriptionSafe` during `npm run seed`.
- **Group carts:** Shared carts use deterministic ID `grp_<CODE>` passed via the `x-group-code` header; personal carts belong strictly to a single `userId`.

---

## 3. Ask vs. Act Decision Table (Genie Agent)

| User Intent / Situation | Agent Mode | Tool / UI Behavior | Rationale |
|---|---|---|---|
| Ambiguous request (*"something nice"*, no cuisine/preference) | **Ask** | Asks 1 concise clarifying question | Avoids wasting tool calls or guessing wrong constraints. |
| Clear discovery (*"spicy under ₹300"*, *"surprise me"*) | **Act** | Calls `recommend_dishes` → renders inline `DishCard` grid | Read-only and hard-filtered by diet, allergens, and budget. |
| Zero safe dishes match current profile | **Ask** | Explains conflict; suggests raising budget or adjusting preference | Never relaxes safety or budget silently. |
| Explicit cart edit (*"add X"*, *"make it two"*, *"swap X for Y"*) | **Act** | Calls `clear_cart` (if swap) + `add_to_cart` → auto `preview_order` | Reversible prior to confirmation; unsafe dishes hard-rejected. |
| Adding from a second restaurant while cart is non-empty | **Ask** | Opens replace-cart confirmation modal | Enforces one-restaurant-per-order without silent cart wipe. |
| Order total `> ₹2,000` | **Ask** | `preview_order` returns `HIGH_VALUE_ACK_REQUIRED` until `ackHighValue: true` | Protects against accidental high-spend orders. |
| Final order placement (*"order it"*, *"yes place it"*) | **Never auto-act** | Waits for user clicking **Confirm & Place Order** (`/api/chat/confirm`) | Chat agent has **no `place_order` tool** — eliminates hallucinated/injected orders. |
| Track / cancel active order | **Act** | Calls `track_order` or `cancel_order` with active `orderId` | Server enforces cancellability against computed lifecycle status. |

---

## 4. Guardrails Design (Defense in Depth)

All safety rules live as pure, unit-tested TypeScript functions in `lib/guardrails.ts` and are enforced **in server code** across every entry point.

| Guardrail | Code | Enforcement Points |
|---|---|---|
| **Diet** (`veg`, `jain`, `eggetarian`, `nonveg`) | `DIET_VIOLATION` | `search_restaurants` (`veg: true` also requires `vegType === 'veg'`), `get_menu`, `add_to_cart`, `preview_order`, `place_order`, `/api/chat/confirm` |
| **Allergens** (trimmed, case-insensitive) | `ALLERGEN_VIOLATION` | Same 6 checkpoints as diet |
| **Closed restaurant** | `RESTAURANT_CLOSED` | `search_restaurants`, `add_to_cart`, `preview_order`, `place_order`, `/api/chat/confirm` |
| **Budget cap** | `BUDGET_EXCEEDED` | `recommend_dishes` (hard ceiling), `preview_order`, `place_order`, `/api/chat/confirm` |
| **High-value ack (`> ₹2,000`)** | `HIGH_VALUE_ACK_REQUIRED` | `preview_order` (blocks until `ackHighValue === true`) |
| **One restaurant per cart** | `CART_RESTAURANT_MISMATCH` | `add_to_cart` + UI replace-cart modal |
| **Prompt injection in restaurant data** | Scrubbed → `[removed]` | Seed-time regex sanitizer creates `descriptionSafe`; runtime APIs and LLM **only ever read `descriptionSafe`**; system prompt treats tool output as untrusted data. |

---

## 5. Atomic Confirmation Protocol

```mermaid
sequenceDiagram
    participant C as Client / UI
    participant S as /mcp or /api/chat/confirm
    participant DB as PostgreSQL (Prisma 8)

    C->>S: preview_order (ackHighValue?)
    S->>DB: Load cart, dishes, restaurant, user profile
    S->>S: Re-run open, diet, allergen, budget, >₹2000 checks
    S->>S: cartHash = sha256(sorted[{dishId, qty}])
    S->>DB: INSERT Confirmation (usedAt=NULL, expiresAt=+5m)
    S-->>C: { confirmation_id, total, items }

    C->>S: place_order(confirmation_id)
    S->>DB: Verify owner, unused, unexpired, matching cartHash
    S->>S: Re-run open, diet, allergen, budget checks
    rect rgb(236, 253, 245)
        Note over S,DB: Atomic db.transaction
        S->>DB: UPDATE Confirmation SET usedAt=NOW() WHERE id=? AND userId=? AND usedAt IS NULL AND expiresAt > NOW()
        alt updatedCount !== 1
            S-->>C: CONFIRMATION_INVALID (replay blocked!)
        else updatedCount === 1
            S->>DB: INSERT Order (immutable JSONB item snapshot)
            S->>DB: DELETE CartItem[] & reset Cart.restaurantId=NULL
            S-->>C: { orderId, status: "PLACED", total }
        end
    end
```

This design defeats **four attack classes** simultaneously:
1. **Unapproved / hallucinated LLM orders** (chat agent cannot call `place_order`).
2. **Post-preview cart tampering** (`cartHash` mismatch → `CART_CHANGED`).
3. **Concurrent replay / double-ordering** (atomic conditional `updateAndCount` in `db.transaction`).
4. **Mid-flight profile or restaurant changes** (guardrails re-checked at placement time).

---

## 6. ETA Formula

Delivery ETA sums dish preparation time with Haversine great-circle travel distance:

$$\text{distance\_km} = 2R \cdot \operatorname{atan2}\left(\sqrt{a},\ \sqrt{1-a}\right), \quad R = 6371\text{ km}$$

$$\text{travel\_minutes} = \max\left(1,\ \lceil \text{distance\_km} \times 3 \rceil\right)$$

$$\text{ETA} = \text{prep\_minutes} + \text{travel\_minutes}$$

---

## 7. Order Lifecycle Simulator

Order state is computed deterministically from elapsed minutes since `placedAt` (avoiding brittle cron jobs on serverless functions), unless the order is explicitly `CANCELLED` or `DELIVERED`:

```mermaid
stateDiagram-v2
    [*] --> PLACED: 0–1 min
    PLACED --> ACCEPTED: > 1 min
    ACCEPTED --> PREPARING: > 5 min
    PREPARING --> OUT_FOR_DELIVERY: > 15 min
    OUT_FOR_DELIVERY --> DELIVERED: > 30 min
    PLACED --> CANCELLED: cancel_order
    ACCEPTED --> CANCELLED: cancel_order
    CANCELLED --> [*]
    DELIVERED --> [*]
```

- `cancel_order` evaluates the **computed** lifecycle status (rejecting cancellations once `PREPARING`, `OUT_FOR_DELIVERY`, or `DELIVERED`).
- `/api/orders/[orderId]/stream` streams status/ETA updates via **SSE** every 5 seconds and closes cleanly on terminal states (`DELIVERED` or `CANCELLED`).

---

## 8. Time-of-Day & Weather Context (`lib/context.ts`)

- Derives the IST meal slot (`breakfast`, `lunch`, `evening`, `dinner`, `late-night`).
- Calls Open-Meteo (free, no API key, 1.8s abort timeout, 10-min in-memory cache) using city coordinates and gracefully falls back to time-of-day only when offline.
- Surfaces a live context pill in the UI, injects a hint into Genie's system prompt, and gives matching dishes a `+0.25` ranking boost in `recommend_dishes` (strictly *after* safety and budget filters).

---

## 9. Security Summary & Known Tradeoffs

| Area | Control / Tradeoff |
|---|---|
| **Password hashing** | Per-user 16-byte random salt + `scrypt` (64 bytes), compared with `crypto.timingSafeEqual`. |
| **Chat & Confirm auth** | Both `/api/chat` and `/api/chat/confirm` require `Authorization: Bearer <token>` matching the user ID. |
| **Eval token input** | Validated via Zod (`diet` enum, non-empty `city`, `allergens[]`, positive `budget`). |
| **Secrets hygiene** | `DATABASE_URL` and `GROQ_API_KEY` are server-only env vars (no `NEXT_PUBLIC_` prefix); `.env*` and `.vercel` are excluded via `.gitignore` (only placeholder `.env.example` is tracked). |
| **Tradeoff — Bearer tokens** | Tokens are random UUIDv4 user IDs (`usr_<uuid>`) rather than signed JWTs to keep `/api/eval/token` zero-config across grading environments. |
| **Tradeoff — SSE auth** | Browser `EventSource` cannot attach custom headers, so `/api/orders/[orderId]/stream` accepts `?token=<token>` in addition to `Authorization: Bearer`. |
| **Tradeoff — Tax line** | UI previews a flat ₹18 taxes/packaging fee; backend order `total` stores the validated cart subtotal (`conf.total`). |
| **Tradeoff — Deterministic eval** | `scripts/eval.ts` tests `/api/eval/token` and `/mcp` directly (25 intents + 7 adversarial traps) rather than running the Groq LLM in a loop, keeping evals fast, reproducible, and `$0.0000` cost. |
