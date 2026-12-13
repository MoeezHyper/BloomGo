# Demo Video Scripts
**Smart Home Gardening and Decoration System**

There are six short scripts, one for each module. Together they run about 12 minutes. Each one starts and ends on its own, so you can record them separately.

## Before you record
1. Run `npm run reset-db` so the demo data is fresh (bookings, decor plans and bouquet orders are dated from today).
2. Run `npm start` and wait until the app opens on the emulator.
3. Start signed out, on the Welcome screen.
4. Have **your own Gmail** open in a browser for Video 1 (password reset codes are emailed when SMTP is set in `backend/.env`; without it the app shows the code in a "Development only" note).
5. Choose a password, e.g. `Bloom2026` (at least 6 characters, with letters and numbers). Later you'll reset it to `Garden2026`.

## Demo accounts
On the Sign-in screen, tap **Use a demo account** and pick an account in the sheet to sign in with it. To switch accounts: **Profile → Sign out**, then **I already have an account. Sign in → Use a demo account**.

| Role | Name | Email | Password |
|---|---|---|---|
| Home owner | Sara Ahmed | sara@demo.com | Demo12 |
| Gardener | Ali Raza | ali@demo.com | Demo12 |
| Decorator | Hina Malik | hina@demo.com | Demo12 |
| Admin | System Admin | admin@shgds.app | Admin1 |

---

## Quick version: what to do, in simple words

**Module 1: Account and Roles**
1. On Welcome, tap Get started, choose Home owner, fill in your details with your Gmail (city Islamabad) and answer the garden questions.
2. Edit your personal details and add a home address.
3. Sign out (you land on Welcome), tap "I already have an account. Sign in", then "Forgot password?", enter the 6-digit code from the email with a new password, and you're signed straight back in.
4. Sign in as Ali, then Hina, then Admin to show each dashboard. As Admin, reactivate Zara.

**Module 2: Flower Knowledge Base**
1. Sign in as Sara (Use a demo account → Home owner), open Explore and scroll the flowers.
2. Tap a category chip, then search "rose" and open Rose to show its care tips and precautions.
3. Go back and clear the search. Apply the Easy and Full sun filters, then tap the heart on Marigold.
4. Clear the filters, then show Marigold in Profile → Favourite flowers.
5. Open the **Ask** tab and ask two questions.

**Module 3: Seasonal Recommender**
1. Open the **Seasons** tab (sun icon) and show the weather card and tips at the top.
2. Scroll down and show the top picks with their match %.
3. Change the city to Murree, then Karachi.
4. While on Karachi, tap Blooming and Sow now.
5. Switch the space to Indoors.
6. Open Calendar, change the month, and tap a flower.

**Module 4: Garden Service Booking**
1. As Sara, tap Home → Book a gardener and show her visits (upcoming and past).
2. Book a new visit: service, Ali, date and time, address, garden details, price estimate, confirm.
3. Sign in as Ali, open Service bookings and accept Sara's new request.
4. Sign back in as Sara and show the visit is now confirmed, with its timeline.

**Module 5: Ceremony Decor Planner**
1. As Sara, tap Home → Plan a ceremony and open her Mehndi plan (Hina has quoted).
2. Plan a new event in six steps and save it.
3. Request Hina as the decorator.
4. Sign in as Hina, open Decor requests and send a quote.

**Module 6: Bouquet & Gift Builder**
1. As Sara, tap Home → Send a bouquet and show the ready-made bouquets and upcoming delivery.
2. Build your own bouquet, then check out with a card and a delivery time.
3. Show the order tracking screen.
4. Sign in as Hina, open Bouquet orders and move today's order to Delivered.

---

# VIDEO 1: Account and Roles (about 2:20)

### 0:00 – 0:15 · Intro
**Show:** Welcome screen.
**Say:** "This is the Smart Home Gardening and Decoration System. In this part I'll show the Account and Roles module: sign-up, profiles, garden setup, role-based dashboards and account recovery."

### 0:15 – 0:55 · Registration and garden profile
**Do:**
1. Tap **Get started**. On "Create your account." choose **Home owner**, then tap **Continue**.
2. On "Your details.", enter your full name, **your Gmail** and the password `Bloom2026` (the strength hint turns to *Strong*). Leave the city as **Islamabad**. Tap **Create account**.
3. On "Let's set up your garden.", choose **Balcony**, **Full sun**, **Beginner** and a couple of favourite colours.
4. Tap **Save & see my picks**.

**Say:** "There are four roles: home owner, gardener, decorator and admin. Passwords are stored as secure bcrypt hashes and every session uses a signed token. I could also continue with Google. After signing up I describe my garden, and the app uses this to personalise recommendations."

### 0:55 – 1:15 · Profile and addresses
**Do:**
1. Open the **Profile** tab, then **Personal details**. Add a phone number and tap **Save changes**.
2. Open **Saved addresses → Add new address**, fill in a street and area (e.g. F-7/2), keep the default switch on and tap **Add address**.

**Say:** "Users can update their details and keep several addresses, with one set as the default. The default address is used later for garden visits and deliveries."

### 1:15 – 1:45 · Account recovery with a 6-digit code
**Do:**
1. Scroll down and tap **Sign out**. You land on the Welcome screen.
2. Tap **I already have an account. Sign in**, then **Forgot password?**. Enter your Gmail and tap **Send code**.
3. In Gmail, open the email and note the 6-digit code.
4. Back in the app, on "Check your email.", type the code, set the new password to `Garden2026` (twice) and tap **Update password**. You're signed straight back in.

**Say:** "If I forget my password, the app emails me a 6-digit code that works for 15 minutes, with five tries. I enter it with a new password and I'm signed straight back in. Any other signed-in devices are signed out."

> If the email is slow, check Spam and cut the wait out of the video. Without SMTP settings, the code appears in a "Development only" note on the same screen: tap **Use code**.

### 1:45 – 2:20 · Role-based dashboards
Sign out, tap **I already have an account. Sign in**, then **Use a demo account** and pick each account in turn (sign out between them). Spend about 10 seconds on each.

| Sign in as | Show | Say |
|---|---|---|
| **Ali (Gardener)** | Dashboard: service bookings, upcoming jobs, skills and availability | "Gardeners get their own dashboard and professional profile." |
| **Hina (Decorator)** | Dashboard: decor requests, bouquet orders, skills and service areas | "Decorators handle ceremony decor and bouquet orders in the areas they serve." |
| **Admin** | **Users** tab → search "Zara" → open her → **Reactivate account** | "The admin manages all accounts. A suspended user can't sign in, and I can reactivate them." |

**Say (close):** "Each role sees screens built for its needs. That's the Account and Roles module."

---

# VIDEO 2: Flower Knowledge Base (about 1:20)

**Setup:** on the Sign-in screen, tap **Use a demo account**, then **Home owner** (sara@demo.com). Wait for the Home screen, then start recording.

### 0:00 – 0:10 · Intro
**Show:** Home dashboard.
**Say:** "Next is the Flower Knowledge Base: a catalog of flowers with care guides, search, favourites and a care chatbot."

### 0:10 – 0:25 · Flower catalog
**Do:** Open the **Explore** tab and scroll the catalog. Tap the **Indoor plants** chip, then **Fresh bouquets**.
**Say:** "The catalog has 39 flowers, grouped into garden flowers, indoor plants and bouquet flowers."

### 0:25 – 0:45 · Search, care guide and precautions
**Do:** Make sure no filters are on (no number on the filter button). Type "**rose**". **Rose** is the first result, so open it. Scroll through water, sun and soil care, then the **precautions**. Go back and clear the search (✕).
**Say:** "I can search by name. Every flower has a full care guide and safety precautions, such as whether it's toxic to pets."

### 0:45 – 0:55 · Filters
**Do:** Tap the filter button, pick **Easy** and **Full sun**, and apply. You'll see 22 flowers.
**Say:** "Filters narrow it down by difficulty, sunlight, colour and more."

### 0:55 – 1:05 · Favourites
**Do:** Tap the **heart on Marigold**. Tap **Clear filters**. Then open **Profile → Favourite flowers**.
**Say:** "I can save flowers to my favourites."

> Don't tap the heart on Rose. Sara has already saved it, so tapping would remove it.

### 1:05 – 1:20 · Care chatbot
**Do:** Open the **Ask** tab (chat bubble icon). Ask "*How often should I water roses?*", then "*What should I plant in November?*"
**Say:** "And the care chatbot answers gardening questions in plain English. That's the Flower Knowledge Base."

---

# VIDEO 3: Seasonal Recommender (about 1:20)

**Setup:** stay signed in as **Home owner** (sara@demo.com). If you signed out, sign in again with **Use a demo account** → **Home owner**.

### 0:00 – 0:10 · Intro
**Show:** Home dashboard.
**Say:** "The Seasonal Recommender suggests the right flowers for the season, location, weather and space."

### 0:10 – 0:20 · Weather tips
**Do:** Open the **Seasons** tab (sun icon). Point to the **weather card** (today's temperature and 7-day forecast), then swipe the **garden tips** cards below it.
**Say:** "Live weather for my city, Islamabad, with practical gardening tips for this week."

### 0:20 – 0:35 · In-season recommendations
**Do:** Scroll down to **Recommended for you**. Point to the first pick (for example **Petunia, 100%**) and its reasons ("In bloom in Islamabad right now", "a perfect match for your space").
**Say:** "These flowers are in season right now, each scored against my garden, with reasons for every pick."

### 0:35 – 0:55 · Location and climate matching
**Do:** Scroll back up and tap **Islamabad ▾**, then choose **Murree**. The climate changes to highlands, much colder, with frost tips. Then tap the city again and choose **Karachi** (coastal and warm). While on Karachi, tap the tabs **Blooming → Sow now**.
**Say:** "Murree is cold and mountainous, so only a few flowers bloom there now. Karachi is warm and coastal, so many more are in bloom." (Read out the counts shown on the tabs.)

> The counts change with the month. In December, Islamabad shows about 24 in bloom, Murree 5 and Karachi 32. If **Next** shows 0 this month, skip it.

### 0:55 – 1:05 · Space suitability
**Do:** Under "Where are you growing?", tap **Indoors**.
**Say:** "Changing the space re-ranks everything. Indoor plants like the Moth Orchid move to the top."

### 1:05 – 1:20 · Seasonal calendar
**Do:** Set the city back to **Islamabad**. Tap **Calendar** (next to "Recommended for you"). Tap a different month (e.g. **Aug**), tap **Sow / plant**, then tap a flower row.
**Say:** "The seasonal calendar shows when to sow and when each flower blooms, month by month. That's the Seasonal Recommender."

---

# VIDEO 4: Garden Service Booking (about 2:30)

**Setup:** signed in as **Home owner** (sara@demo.com), on the Home tab. Record on a day when it's before 4 PM, so there are free slots this week.

### 0:00 – 0:10 · Intro
**Show:** Home dashboard, scrolled to **Services**.
**Say:** "The Garden Service Booking module lets a home owner book a trusted gardener for a visit, see the price up front and track the booking."

### 0:10 – 0:25 · My garden visits
**Do:** Tap **Book a gardener**. Show "Your garden visits." with the **Upcoming** tab (a confirmed monthly maintenance visit with Ali, and a request waiting for him). Tap **Past** to show a completed pest control visit and a cancelled one.
**Say:** "Here I see my upcoming and past visits. Each booking keeps its status: requested, confirmed, in progress, completed or cancelled."

### 0:25 – 1:30 · Book a visit (seven short steps)
**Do:**
1. Tap **Start booking**. On "What does your garden need?" choose **Pruning & hedge trimming** and show what's included. Tap **Continue**.
2. On "Who should come?" choose **Ali Raza** (show his jobs done and areas). Mention the other option, **Any available gardener**. Tap **Continue**.
3. On "When suits you?" pick a **Monday to Thursday** date and a free 2-hour slot. Tap **Continue**.
4. On "Where is the garden?" Sara's default Islamabad address is already selected. Tap **Continue**.
5. On "Tell us about the garden", choose **Small**, type a note such as "Bougainvillea on the boundary wall needs shaping." (adding a photo is optional). Tap **Continue**.
6. On "Your price estimate", show the lines: base price × size, visit fee and the **weekday discount**. Under **Add extras**, tick **Green waste removal** and watch the total change. Tap **Continue**.
7. On "Check and confirm", tap **Confirm booking · Rs …**. The "Request sent" screen appears. Tap **View booking**.

**Say:** "I choose the service, the gardener and a time slot. Slots that are already taken are hidden, so a gardener can never be double-booked. The price is worked out on the server line by line: the base price for my garden size, extras, a visit fee for my city and 10% off on weekdays. Then I confirm and the request goes to Ali."

### 1:30 – 2:05 · The gardener accepts
**Do:**
1. Sign out and sign in as **Gardener** (ali@demo.com).
2. On the dashboard tap **Service bookings**. On the **Requests** tab, show Sara's new request and Ayesha's **open** lawn request ("Open to all gardeners nearby").
3. Tap **Accept** on Sara's pruning request. Then open the **Upcoming** tab to show it in his schedule.

**Say:** "On the professional side, Ali sees new requests with the address, notes and photos. Open requests go to every gardener nearby, and the first to accept gets the visit. On the day, he starts the visit and marks it completed with a note."

### 2:05 – 2:30 · Confirmed, with a timeline
**Do:**
1. Sign out and sign in as **Home owner** (sara@demo.com). Tap **Book a gardener** and open the pruning visit.
2. Show the **Confirmed** status, Ali's phone number, the price and the **Activity** timeline. Point to **Reschedule** and **Cancel booking**.

**Say:** "Sara now sees the visit confirmed, with Ali's contact details and a full activity history. She can reschedule or cancel up to 12 hours before. That's the Garden Service Booking module."

---

# VIDEO 5: Ceremony Decor Planner (about 2:30)

**Setup:** signed in as **Home owner** (sara@demo.com), on the Home tab.

### 0:00 – 0:10 · Intro
**Show:** Home dashboard, **Services** section.
**Say:** "The Ceremony Decor Planner helps a family plan the flowers and decor for an event, see the cost, and book a decorator."

### 0:10 – 0:35 · An existing plan with a quote
**Do:** Tap **Plan a ceremony**. Under **Your plans**, open **Sana's Mehndi on the lawn**. Scroll through the **Theme and palette** (Mughal marigold and jasmine), **Flowers and petals**, **Stage, entrance and decor**, **Cost breakdown**, and the decorator box showing **Hina Malik** and her quote of **Rs 315,000**. Go back.
**Say:** "Sara has already planned her sister's Mehndi. The planner worked out how many flowers, petals and garlands are needed and what everything costs, and Hina has sent a quote."

### 0:35 – 1:35 · Plan a new event (six steps)
**Do:**
1. Tap **Plan a ceremony** (or **Start a new decor plan**).
2. **Event:** "What are you celebrating?" choose **Engagement**. Tap **Continue**.
3. **Details:** pick a date about four weeks away and an evening time, keep the city **Islamabad**, choose **Indoor hall**, set **Guests 120**, **Area 1500** and a budget inside the typical range shown. Tap **Continue**.
4. **Theme:** show the themes ranked by score, with the **Best match** badge, the reasons, and the in-season or imported flower tags. Pick the top theme. Tap **Continue**.
5. **Decor:** choose a **Stage backdrop** (e.g. Arch frame with florals), an **Entrance arch / gate** and some **Table centrepieces**. Tap **Continue**.
6. **Estimate:** show the **Flower and petal estimate** (stems per flower) and the **Cost breakdown** against the budget. Tap **Continue**.
7. **Review:** name the plan (e.g. "Engagement dinner"), add a note, and tap **Save plan**.

**Say:** "In six short steps I describe the event. The planner scores nine decor themes for my event type, budget per guest, venue and which flowers are in season in Islamabad that month. Then it estimates the stems, petals and garlands for each decor piece, adds labour and transport, and compares the total to my budget, with ideas to save money."

### 1:35 – 1:55 · Request a decorator
**Do:** On the saved plan, tap **Request a decorator**. Choose **Hina Malik**, write a short message, and tap **Send request**.
**Say:** "When I'm happy with the plan, I send it to a decorator who serves my city. My phone number is only shared after they send a quote."

### 1:55 – 2:30 · The decorator quotes
**Do:**
1. Sign out and sign in as **Decorator** (hina@demo.com).
2. On the dashboard tap **Decor requests**. Show the **New**, **Accepted** and **Past** tabs (the Mehndi is accepted; Ayesha's birthday was declined).
3. Open Sara's new **Engagement dinner** request on the **New** tab. Scroll the event details, theme and planner estimate.
4. Tap **Send quote**, enter an amount (e.g. `150000`) and a note such as "Includes fresh flowers, setup and teardown." Tap **Send quote**.

**Say:** "Hina sees the full plan, with the theme, flower list and the planner's estimate. She can send a quote or decline with a reason, and after the event she marks it complete. That's the Ceremony Decor Planner."

---

# VIDEO 6: Bouquet & Gift Builder (about 2:20)

**Setup:** signed in as **Home owner** (sara@demo.com), on the Home tab. If it's after 2 PM, the earliest delivery is tomorrow.

### 0:00 – 0:10 · Intro
**Show:** Home dashboard, **Services** section.
**Say:** "The last module is the Bouquet and Gift Builder: send ready-made bouquets or design your own, and track the delivery."

### 0:10 – 0:30 · Gifts home
**Do:** Tap **Send a bouquet**. Show **Upcoming deliveries** (the Blush garden bouquet for Amna). Tap the occasion chips under **Ready-made bouquets** (e.g. **Anniversary**, then **All**). Scroll to **Your saved designs** (Ammi's favourite).
**Say:** "There are nine ready-made bouquets for different occasions, my upcoming deliveries, and designs I've saved."

### 0:30 – 1:10 · Build a bouquet
**Do:**
1. Tap **Start designing**.
2. Under **Flowers**, tap **Add a flower**, choose **Rose**, pick **red** and set the count (e.g. 9). Add a second flower, such as **white Lily**.
3. Pick greenery (**Baby's breath**), a **Wrapping** (Luxe black), a **Ribbon** (Gold) and a **Size** (Classic). Watch the preview and the price change.
4. Open the **Price breakdown** to show the price per stem, greenery, wrapping, size and delivery.
5. Tap **Continue**.

**Say:** "I choose each flower, its colour and the number of stems, then greenery, wrapping, ribbon and size. The bouquet preview and the price update straight away, and the server checks the final price."

### 1:10 – 1:40 · Checkout
**Do:**
1. **Greeting card:** To "Ammi", a short message, From "Sara".
2. **Recipient:** a name and mobile number. The **Delivery address** is filled from Sara's default address in Islamabad.
3. **Delivery date & time:** pick a day and the **Evening** window. Turn on **Keep it a surprise**.
4. **Add a little extra:** tick **Box of chocolates**.
5. Check the **Summary** and tap **Place order · Rs …**.

**Say:** "At checkout I add a card, the recipient, the delivery address and a time window, and choose extras. Delivery fees depend on the city. I pay the florist when they confirm by phone, and I can cancel free until they start preparing."

### 1:40 – 1:55 · Order tracking
**Do:** On the order screen, show the **Status** steps (Placed → Preparing → Out for delivery → Delivered), **Change delivery**, **Edit card** and **Cancel order**.
**Say:** "I can track the order, change the delivery time or card until the day before, or order the same bouquet again later."

### 1:55 – 2:20 · The florist delivers
**Do:**
1. Sign out and sign in as **Decorator** (hina@demo.com).
2. On the dashboard tap **Bouquet orders**. Show the **New**, **In progress** and **Delivered** tabs and the search box.
3. On **New**, find Usman's **Sunshine sunflowers** order (due today). Tap **Start preparing**, then **Send out for delivery**, then **Mark as delivered**.

**Say:** "Decorators also act as florists. Hina sees every order in her cities, with surprise deliveries clearly marked, and moves each one forward. An order can only go out for delivery on its delivery day. That covers all six modules. Thanks for watching."

---

## After recording
- Run `npm run reset-db` to restore the demo data (Zara suspended again, Sara's favourites, bookings, decor plans and bouquet orders, and so on). This also removes the account you created.
