# Postdated

A register for post-dated cheques. Traders take cheques dated weeks or months ahead, and write their own against them.
The interesting part is one question: **if these two cheques bounce, can I still cover my own?**

![The cover check. Two ticked cheques would leave the shop Rs 75,500 short, and a chart shows the balance day by day.](docs/cover-check.png)

## Run it

You need Node 22.18 or newer. Nothing else: the register is a SQLite file in `data/`, made on the first start.

```
npm install
npm run dev
```

Open http://localhost:3000. **Try the demo** opens a made-up fabric shop that you can look at as owner, staff or viewer.
To keep real cheques, press **Open a register** and type them in or import them.

| Command | What it does |
| --- | --- |
| `npm run dev` | The site on port 3000, reloads on save |
| `npm test` | 158 tests, the server ones against a real database |
| `npm run build` then `npm start` | The production site |
| `npm run lint` and `npm run typecheck` | Checks on the code |
| `npm run user:password -- name@example.com` | A new password for someone who forgot theirs |

## What is in it

- **Cover check:** tick the cheques that worry you and see, day by day, whether your own will still be paid. It counts
  bank days, holidays and clearing time, and points out which cheques would leave you short together
- **Entering cheques:** one at a time, twelve monthly ones in one go, or from Excel or CSV with the columns matched for you
- **Passed on to a supplier:** if the cheque bounces you see where it has been, who owes you, and whom you now owe
- **Deposit list:** what goes to the bank tomorrow, to print, save as PDF or send on WhatsApp
- **Customers:** who pays on time, who asks you to wait, who bounces
- **Photos:** the account number is blacked out before the photo leaves the phone
- **Team:** owner, staff and viewer, invited by link, with a history of who changed what
- **Export** to Excel, CSV or PDF, and WhatsApp messages written for you

It starts with the currency, number style, bank holidays and bank names of 15 countries, from Pakistan and India to the Gulf,
and all of it can be changed.

## Where things are

| File | Job |
| --- | --- |
| `src/lib/cover.ts` | The cover check. The heart of the project, start here |
| `src/lib/cheque.ts` | What can happen to a cheque, and in which order |
| `src/lib/calendar.ts` | Bank days: weekends, holidays, clearing |
| `src/lib/import.ts` | Making sense of someone's own spreadsheet |
| `src/server/cheques.ts` | Saving cheques and steps, always together with the history |
| `src/server/photos.ts` | Blacking out, resizing and storing photos |
| `src/server/db/schema.ts` | The tables. `npm run db:generate` writes a migration after a change |
| `src/app/` and `src/components/` | The pages, and the parts they are made of |
| `tests/` | The rules, the register, the team, photos and files |

## Put it online

Hosts such as Vercel do not keep files, so the register needs a hosted database there. [Turso](https://turso.tech) speaks the same SQLite.

1. Make a database on Turso and create a token for it.
2. Import this repository on Vercel and set `DATABASE_URL` (it starts with `libsql://`) and `DATABASE_AUTH_TOKEN`.
3. Deploy. The tables are made on the first visit.

On a computer or server of your own the file in `data/` is enough. Put https in front, and back that folder up.

## Good to know

- **It sends no email.** Invites go by link, and a forgotten password is reset with the command above.
- **WhatsApp opens with the message ready.** Nothing goes out until you press send.
- **Eid and other holidays that follow the moon** have to be added in Settings once they are announced.
- **You mark the account number yourself.** The app does not look for it in the photo.
- **It is a register, not a bank feed.** Type in the balance now and then, and it keeps count from there.
