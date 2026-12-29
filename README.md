# Sillage

A perfume store with a customer shop and a password-protected admin. It runs on Node 24.

```
npm install
npm start
```

- Shop: http://localhost:3000
- Admin: http://localhost:3000/admin

The first time you open the admin, it asks you to choose a password. Whoever opens it first chooses, so do this right after publishing.

## Online

The live store is https://sillage-store-zeta.vercel.app. It runs on Vercel (project `sillage-store`) with a Neon Postgres database (`sillage-db`) that holds the products, orders and photos. It is separate from the store on your computer: changes in one don't show in the other.

To publish code changes:

```
npx vercel deploy --prod
```

Preview deployments have no database on purpose, so they can't touch real orders. Their shop pages show an error.

## Commands

| Command | What it does |
|---|---|
| `npm start` | Runs the store |
| `npm run dev` | Runs it and restarts when a server file changes |
| `npm test` | Tests the server against a temporary database. Set `TEST_DATABASE_URL` to run it on a real Postgres server |

## Settings

Set these as environment variables.

| Name | Default | Use |
|---|---|---|
| `PORT` | `3000` | |
| `HOST` | `127.0.0.1` | Use `0.0.0.0` to accept visitors from other computers |
| `DATABASE_URL` | none | A Postgres address. Without it, the store keeps its data in `DATA_DIR` |
| `DATA_DIR` | `./data` | Where local data lives |
| `SECURE_COOKIES` | off | Set to `1` when the store is served over HTTPS |

Forgot the admin password? Run this on the store's database (on Vercel: Storage, `sillage-db`, open in Neon, SQL Editor), then open the admin to choose a new one:

```sql
DELETE FROM admin; DELETE FROM sessions;
```

## Layout

- `api/index.js` and `vercel.json`: how Vercel runs the store.
- `server/`: HTTP and routes (`app.js`), database (`db.js`), sign-in (`auth.js`), and one file each for products, orders and discounts. Input rules are in `validate.js`.
- `public/js/`: `router.js` changes pages, `ui.js` holds dialogs, toasts and motion helpers, `bottle.js` draws bottles, and `views/` has one file per page.
- `public/css/`: `tokens.css` holds every colour, size and duration. The interface stays neutral; the only strong colour comes from each perfume's liquid.

## 3D bottles

The bottles are built in code (`public/js/three/`) from each product's shape, liquid colour, name and size, so a new product gets one automatically. A product with a photo shows the photo instead. Browsers without 3D show flat drawings.

`public/js/vendor/three.js` holds only the parts of [three.js](https://threejs.org) the store uses. After adding one to `scripts/three-entry.js`, or updating three.js, run `npm run vendor`.

## Speed

Vercel runs `npm run build`, which packs `public/` into `dist/`: small bundles that browsers keep for good. The shop's pages are written on the server (`server/pages.js`) with the products inside, and Vercel's edge keeps a copy, so they show before any script has loaded. The browser then checks the database in the background and updates the page if something changed. Carts and orders always use the database. Local runs use `public/` directly and need no build.
