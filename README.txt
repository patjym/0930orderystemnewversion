0930 Coffee Co. - ordering website (Cloudflare Pages)

FILES (keep this structure):
  package.json
  functions/api/[[path]].js   <- orders, queue, login, passwords, menu prices, reset
  public/index.html, script.js, styles.css, hero.svg, _routes.json
  public/hero.jpg  <- the home page background photo (replace it with another photo of the same name any time)

DEPLOY (one time):
  1. Create the database:   npx wrangler d1 create coffee-db
     (or Cloudflare dashboard > Storage & Databases > D1 > Create). The table is created automatically.
  2. Deploy from this folder:   npx wrangler pages deploy public --project-name 0930-coffee
     (wrangler finds the "functions" folder next to "public" by itself).
  3. Cloudflare dashboard > Workers & Pages > your project > Settings:
       Bindings > Add > D1 database > variable name:  DB   > pick coffee-db
       Variables and Secrets (add as Secrets):
         TOKEN_SECRET     any long random text
         ADMIN_PASSWORD   first admin password (default 1234)   - can be changed later on the dashboard
         STAFF_PASSWORD   first staff password (default staff123)
         RECOVERY_CODE    secret code for the "Forgot password?" screen (keep it private)
  4. Deploy once more (step 2) so the binding and variables take effect.

QUEUE:
  Orders that are Pending or Preparing wait in line in the order they were placed.
  Customers see their place in line when they order and on Track order; it moves up by itself
  as earlier orders become Ready or Completed.

RECEIPT:
  Track order > View receipt > Print receipt (customers).
  Dashboard > Details (or double-click an order) > Print receipt (staff). Prints a narrow 80mm-style slip.

PASSWORDS:
  Change your own: Dashboard > Change password.
  Staff forgot it: admin uses Dashboard > Accounts > Set new staff password.
  Admin forgot it: Login > Forgot password? > username + RECOVERY_CODE + new password.
