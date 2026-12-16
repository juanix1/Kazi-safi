# Kazi Safi: setup (Supabase, free to start)

You can do all of this from your phone's browser.

## 1. Create the project
1. Go to **supabase.com** and sign up.
2. Tap **New project**, name it `kazi-safi`, set a **database password** (save it), pick the region closest to Kenya.
3. Wait a minute or two while it sets up.

## 2. Create the database
1. Open **SQL Editor > New query**.
2. Open `backend/schema.sql`, copy **everything**, paste it in and tap **Run**. You should see "Success".
3. If you see an error, copy the exact message and send it to Claude.

## 3. Sign-up settings
- **Authentication > Providers > Email**: while testing, turn **off** "Confirm email". Turn it **on** again before real launch.
- **Authentication > URL Configuration**: set **Site URL** to your website address (for example `https://juanix1.github.io/Kazi-safi/`) so password-reset emails work.

## 4. Connect the app
1. In Supabase open **Project Settings > API** and copy the **Project URL** and the **anon public** key.
2. In Termux, in your project folder: `nano config.js`. Replace the two `PASTE_...` values, then save (Ctrl+O, Enter, Ctrl+X).
3. The anon key is meant to be public. **Never put the `service_role` key in the website.**

## 5. Run it on your phone
```
cd ~/kazi-safi
python -m http.server 8080
```
Open **http://localhost:8080** in your browser.

## 6. Make yourself the admin
1. Sign up in the app as a client with your own email.
2. In Supabase **SQL Editor** run:
```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = 'YOUR-EMAIL-HERE');
```
3. Log out and in again. An **Admin** tab appears. There you verify fundis, decide disputes, release money when a client stays silent for 3 days, and mark payouts as sent.

## What the database protects
- Money steps (pay, start, deliver, approve, release, refund) can only happen through safe functions, in the right order, by the right person.
- A fundi cannot mark work delivered without a progress photo.
- Phone and M-Pesa numbers are private. Phone numbers typed in chat are hidden.
- Nobody can make themselves an admin or release money by calling the internal helpers.

## IMPORTANT: payments are in test mode
The app starts in **test mode** (`app_settings.demo_payments = 'true'`): the "Pay" button only records a pretend payment. **No real money is held or moved.** A banner on every page says so.

Do not take real clients' money until:
1. You have a licensed payment partner (for example IntaSend or Pesapal) holding the money, not your own account or phone.
2. A lawyer has reviewed the rules and the Central Bank of Kenya requirements.
3. The partner's confirmation is connected so a milestone becomes "secured" only after a real M-Pesa payment is confirmed. Claude can build this next once you pick a partner.

Until then, use the app to onboard real fundis, collect their photos, and run pretend jobs to learn how it works.
