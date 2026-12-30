<img src="public/logo.svg" alt="HearthOS logo" width="96" />

# HearthOS

**The operating system for your family.** HearthOS is a shared kitchen display that shows the day at a glance and keeps everyone's events, tasks, meals and groceries in one place.

I designed and built it for my own family as a homemade take on the Skylight Calendar. The live app is at [hearthos.vercel.app](https://hearthos.vercel.app). [Visit the demo family](https://hearthos.vercel.app/?demo) to look around without signing in.

## What it does

Swipe between four screens, or use the menu:

| Screen       | What's on it                                                                           |
| ------------ | -------------------------------------------------------------------------------------- |
| **Home**     | A scene you choose with the time and weather, beside today, tomorrow and dinner        |
| **Calendar** | Day, week, month and agenda views, a filter for each person, and a 7-day forecast      |
| **Tasks**    | A column for each person, with due dates, routines and what's been finished            |
| **Kitchen**  | Tonight's dinner, the next six days, and a grocery list sorted by aisle                |

- **Moving in is the fun part.** Setup lights a candle on the mantel for each person, in their own color, while the room behind it takes on your scene, your weather and your theme.
- **Every screen has its own look.** Pick from six themes, each in light and dark, or let Auto go dark at sunset. The choice is saved on that device, so the kitchen display can be light while a tablet is dark.
- **Scenes set the mood.** Choose a fireplace, a starry sky, a snowfall, a bright beach or soft moving color, or let the scene follow the time of day.
- **It rests when you do.** After a few minutes without a touch, the screen fades to the scene. The first tap only wakes it. At night it can go black, with only a dim clock, between hours you choose.
- **The forecast is a tap away.** The next 12 hours, seven days, weather alerts, and sunrise and sunset, for towns in the United States.
- **Google Calendar stays in charge.** Add, edit, repeat, drag and delete events here, and each change is saved straight to Google.
- **Several Google calendars, one family calendar.** Each parent connects their own Google account and chooses what each calendar shows: everything, only when they're busy, or nothing. An invitation on two calendars appears once, with both faces, and one that someone declined leaves out theirs. A new event is saved to one calendar.
- **Every event has a person.** HearthOS saves who an event is for inside the Google event, and adds their name to its title in Google Calendar. For events added elsewhere it goes by whose calendar it's on, or by the name, so "Dentist - Sam" takes Sam's color.
- **Busy weeks stay readable.** Week has a row for each person or for each part of the day, so events never squeeze each other. Work and school fold into one line per person. Events titled "Work", "School", "Preschool" or "Daycare" fold by themselves, and a switch on the event form covers the rest.
- **Calendar access stays on the server.** Google's access is encrypted with a key that only the server functions in `api/` have. Screens only receive events, and a calendar shared as busy, or an event marked private in Google, never sends its details. If Google ends its access, a reconnect button appears, and disconnecting cancels it at Google too.
- **Routines reset themselves.** Daily tasks come back at midnight at home, weekly ones when your week starts (Sunday or Monday) or on the days you choose, and monthly ones on the 1st.
- **Dinner fills the grocery list.** Give a meal its ingredients, and one tap adds whatever isn't on the list yet. Type "milk, apples, dish soap" and each finds its own aisle.
- **Mistakes are easy to take back.** Deleting a task, a meal or a full cart offers an undo, and finished tasks stay in the history for two weeks.
- **Your data is yours.** Settings downloads every task, meal and grocery item as one file.
- **Lists update live.** Tasks, meals and groceries changed on one screen appear on any other screen signed in to the same account.

## Built with

- **React** and **Vite** for the app
- **Supabase** for sign-in, the database and live updates
- **Google Calendar API** for events
- **National Weather Service API** for forecasts and alerts, and the **US Census Bureau's** place list to find a town by name
- **Framer Motion** for swiping between screens

## Run it yourself

You need Node 22.12 or newer, a Supabase project and a Google Cloud project.

1. **Install it**

   ```sh
   git clone https://github.com/Keanu-Weeves/skylight-dashboard.git
   cd skylight-dashboard
   npm install
   ```

2. **Add your Supabase details** in a file named `.env.local`

   ```sh
   VITE_SUPABASE_URL=your-project-url
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```

3. **Set up Google sign-in**
   - In Google Cloud, turn on the Google Calendar API and create an OAuth client. Its redirect URI is your Supabase address ending in `/auth/v1/callback`. When you deploy, add your live address ending in `/api/google-connect` as a second one, which is what connects calendars.
   - While the Google app is in testing, add each Google account you'll use as a test user. Only listed accounts can sign in or connect a calendar.
   - In Supabase, turn on the Google provider with that client's ID and secret.
   - In Supabase, under **Authentication → URL Configuration**, set the Site URL to `http://localhost:5173`. When you deploy, change it to your live address.

4. **Create the tables** listed below, then start the app

   ```sh
   npm run dev
   ```

`npm run dev` doesn't run the server functions, so calendars stay empty there. The demo shows them with made-up events.

The first time you sign in, a short setup asks for your family's name, who lives there, your town and the look you want.

The demo at `/?demo` needs neither Supabase nor Google. It keeps its made-up family in memory (`src/demo`), so nothing anyone does there is saved.

### Deploy it

The server functions are written for Vercel. Add these settings there, then deploy:

| Setting                                          | Value                                    |
| ------------------------------------------------ | ---------------------------------------- |
| `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` | The same values as in `.env.local`       |
| `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`    | The same Google client you gave Supabase |
| `CALENDAR_KEY`                                   | 32 random bytes in base64, as made below |
| `ALERT_URL`                                      | Your private ntfy address (optional)     |

`CALENDAR_KEY` locks the calendar access that HearthOS stores. Make one with this command and keep it only in Vercel. If it's lost or changed, everyone has to reconnect their calendars, and nothing else is affected.

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

`ALERT_URL` is optional. It sends crash alerts to your phone, as described below.

Never add `VITE_` to the Google names, `CALENDAR_KEY` or `ALERT_URL`. Vite puts anything with that prefix in the browser code, which would expose the secrets.

While the Google app's publishing status is **Testing**, Google ends calendar access after 7 days. Set it to **In production** to stay connected.

Run the tests with `npm test`. They cover the server functions, attempts to reach another family's calendars, crash recovery, the database scripts, when tasks reset and come due, how meals and groceries are sorted, where calendar events are placed and when they fold, how towns are found, the demo family, the data download, what is sent to Google Calendar, and whether text is readable in every theme.

### Know when something breaks

- **Crashes:** a screen that crashes starts again by itself. To get an alert on your phone, install [ntfy](https://ntfy.sh), subscribe to a topic with a long random name, and set `ALERT_URL` to `https://ntfy.sh/` followed by that name. Anyone who knows the name can read the alerts, so keep it private. Alerts say what failed and where, with anything quoted, such as an event's title, taken out.
- **Outages:** GitHub checks the live site every hour (`.github/workflows/live-site.yml`) and emails you if it fails. GitHub pauses scheduled checks after 60 days without activity in the repo. Turn them back on under **Actions**.
- **Pull requests:** lint, tests and the build run on each one (`.github/workflows/checks.yml`). On Mondays they run again with a check for package security problems.

### Tables

These are the columns the app uses:

| Table         | Columns |
| ------------- | ------- |
| `hubs`        | `id`, `owner_id`, `family_name`, `weather_location`, `week_starts_on`, `created_at`               |
| `hub_accounts` | `user_id`, `hub_id`, `role`, `created_at` |
| `hub_members` | `id`, `hub_id`, `name`, `color`, `avatar`, `created_at`                                           |
| `tasks`       | `id`, `hub_id`, `title`, `frequency`, `repeat_days`, `due_on`, `assigned_to`, `is_completed`, `completed_at`, `created_at` |
| `meals`       | `id`, `hub_id`, `title`, `planned_on`, `day_of_week`, `cook_id`, `ingredients`, `on_list`, `emoji`, `created_at` |
| `groceries`   | `id`, `hub_id`, `item_name`, `category`, `is_checked`, `created_at` |
| `task_history` | `id`, `hub_id`, `task_id`, `title`, `assigned_to`, `completed_at` |
| `saved_meals` | `id`, `hub_id`, `title`, `ingredients`, `created_at` |
| `google_accounts` | `id`, `hub_id`, `google_id`, `email`, `secret`, `created_at` |
| `shared_calendars` | `id`, `hub_id`, `account_id`, `google_calendar_id`, `name`, `person_id`, `detail`, `writable`, `routine`, `default_since`, `created_at` |

`is_completed` and `is_checked` should default to `false`, and `id` and `created_at` should fill themselves in.

Create `hubs`, `hub_members`, `tasks`, `meals` and `groceries` yourself, then run these in Supabase's SQL editor, in this order. Run each one before deploying a version of the app that needs it.

1. [`20261229000000_protect_family_data.sql`](supabase/migrations/20261229000000_protect_family_data.sql) limits each account to one hub, adds `tasks.completed_at` and creates the `save_hub` function that Settings uses.
2. [`20261230000000_tasks_and_kitchen.sql`](supabase/migrations/20261230000000_tasks_and_kitchen.sql) adds due dates, chosen days, dated meals, the task history and favorite meals. It protects its two new tables itself.
3. [`20261230100000_restore_list_access.sql`](supabase/migrations/20261230100000_restore_list_access.sql) makes sure a signed-in family can use its tasks, meals and groceries, and no one else's.
4. [`20261231000000_week_start.sql`](supabase/migrations/20261231000000_week_start.sql) adds `hubs.week_starts_on` and lets `save_hub` save it.
5. [`20270101000000_family_accounts.sql`](supabase/migrations/20270101000000_family_accounts.sql) adds `hub_accounts`, which says who belongs to each family, and makes every privacy rule use it. **Don't run the first four again after this one.** They would bring back the old rules, which only know the owner.
6. [`20270102000000_shared_calendars.sql`](supabase/migrations/20270102000000_shared_calendars.sql) adds the connected Google accounts and their calendars, under the same privacy rule. It creates both tables itself.

The last two scripts set the privacy rules for every table above. The anon key is visible to anyone who opens the app, so those rules are what keep a family's data private. They all ask one function, `private.my_hubs()`, and families, people and accounts can only be changed through functions like `save_hub`. **Turn on row level security for any table you add**, and give it the same rule. For live updates, also add `tasks`, `meals` and `groceries` to Supabase's realtime publication.

## Status

HearthOS works, and I'm still finishing it. Known gaps:

- The database can hold several accounts per family, but there's no way to invite one yet, so a family still shares a single sign-in. Invites are next.
