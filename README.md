# Ulta Soundbox

**Every shop in India has a soundbox that shouts when money comes in. This one shouts when yours goes out.**

*Ulta* means *the other way round*. Pay ₹349 for a midnight Swiggy, and the shop's box says it received ₹349. A moment later yours says, in your own language and your mother's tone of voice, that ₹349 is gone, and asks what was wrong with the food at home.

Built for the Sarvam Year-End Hackathon, **Save More Money** track.

**[Try it](https://ulta-soundbox.blackdrop-web.workers.dev)** · **[Watch the demo](https://ulta-soundbox.blackdrop-web.workers.dev/demo.html)**

![The soundbox](public/og.png)

## Why

UPI took the pain out of paying, and the pain was useful. Cash you could feel leaving; a green tick you cannot. Expense apps wait for you to open them. A soundbox does not wait: it says it out loud, at once, in front of whoever is in the room.

## What it does

- **Hears every payment.** Forward bank messages from your phone and the box speaks by itself. You can also hold the button and talk ("auto ke dedh sau diye"), type, or photograph a bill.
- **Gets louder the less you needed it.** Medicines are whispered. The fourth food order of the week is not. A real need is never shouted, even when you are over your limit.
- **Steps in before you pay.** Show it a cart screenshot or ask "can I buy shoes for 3,000?". It answers in days of your own limit and percent of your own goal. Skip it, and the money counts towards the goal.
- **Speaks 11 languages.** Each phone in the house can use a different one. Yours in Hindi, Amma's in Tamil, same payment.
- **Lives in a real box.** Any old phone becomes the device. [Print the cardboard shell](public/shell.html), sized to your phone.
- **Can use a real family voice**, if that person reads a permission sentence aloud. The recording is the consent, and it is checked before a voice is made.

## How Sarvam is used

| Product | Job | Code |
| --- | --- | --- |
| **Sarvam 105B** | Reads the amount and shop out of a bank message, turns speech into one of eight actions with tool calling | [`src/brain.js`](src/brain.js) |
| **Sarvam 105B Conversations** | Writes the one line the box says, fresh in the language of each box in the house | [`src/brain.js`](src/brain.js) |
| **Sarvam Prism** | Checks that money really moved (not a bill reminder, advert or failed payment), picks the category, and gives the probability that a spend was a need. That sets the volume | [`src/brain.js`](src/brain.js), [`src/money.js`](src/money.js) |
| **Saaras v4** | Hears code-mixed speech in any Indian language; checks the voice permission | [`src/sarvam.js`](src/sarvam.js) |
| **Bulbul v4 Flash** | Speaks, with a voice for each language and character | [`src/lang.js`](src/lang.js) |
| **Sarvam Translate** | Backup for the other boxes in the house, when 105B has not written a line in their language | [`src/box.js`](src/box.js) |
| **Document AI** | Reads the shop, total and items off a bill | [`src/sarvam.js`](src/sarvam.js) |
| **Token Factory** (Gemma 4) | Reads the price off a cart screenshot or price tag | [`src/sarvam.js`](src/sarvam.js) |
| **Instant Voice Cloning** | The family voice | [`src/box.js`](src/box.js) |

```mermaid
flowchart LR
  A[Bank message] --> G[Guard: block OTPs,<br>strip account details]
  V[Voice] --> S[Saaras v4] --> L
  B[Bill] --> D[Document AI] --> K
  C[Cart photo] --> T[Token Factory] --> P
  G --> L[Sarvam 105B<br>+ Prism check] --> K[(Khata)]
  K --> P[Prism: need? regret?] --> W[105B writes one line]
  W --> N[Number check, in every box's language] --> U[Bulbul v4] --> X((Box))
  P -. sets the volume .-> X
```

The page shows this trail live under the box, with the time each step took.

## Rules the code keeps

- **No model ever says an amount.** Amounts are spoken from fixed phrases. An amount read from a message must literally appear in it, and a line containing a number we did not supply is thrown away.
- **It only speaks when money has moved.** Bills due, payment requests, failed payments and cashback adverts stay silent.
- **One-time passwords never leave.** They are caught in code and not sent to any API. Balances, account, card, phone and reference numbers are stripped before a model sees a message, and the raw message is not stored.
- **Other boxes hear announcements only.** They cannot see the khata or change anything.
- **You can erase it.** One button deletes the box, its history and any cloned voice. Unused boxes delete themselves after 45 days.

## Run it

You need Node 22 or later and a [Sarvam API key](https://indus.sarvam.ai/key-management).

```bash
git clone https://github.com/thegoodengineer/ulta-soundbox
cd ulta-soundbox
npm install
echo "SARVAM_API_KEY=your_key" > .dev.vars
npm run dev      # http://localhost:8787
npm test
```

To put it online on Cloudflare's free plan:

```bash
npx wrangler deploy
npx wrangler secret put SARVAM_API_KEY
```

There is no build step and no framework: a Cloudflare Worker, one Durable Object per box for its state and live connections, and plain HTML, CSS and JavaScript.

## Make it hear real payments

On Android, an automation app such as MacroDroid can POST each bank message to your box. The box's private address and the steps are under **Shout on every real payment**. The bank's SMS and the UPI app's notification for one payment are recognised as the same payment. To try it from a terminal:

```bash
curl -X POST -H 'content-type: text/plain' "$YOUR_BOX_ADDRESS" \
  -d 'Rs.20.00 debited from A/c XX4821 to VPA rajuchai@ybl. UPI Ref 636412349999'
```

## Limits

- "Kept" money is a promise you made to yourself. The box does not move money.
- iPhones do not let apps forward every SMS as freely as Android; talking and photos work everywhere.
- The public demo has daily caps so that it cannot run out of credits.

## Licence

MIT. QR codes by [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT). Type is Anek by Ek Type.
