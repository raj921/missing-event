# Product

## Riya's real problem

Her server was down for 20 minutes, but that is not what ruined her morning. She couldn't answer three questions: which events did I miss, which customers does that affect, and how do I get them back?

So the most important thing she needs to do is find out what was missed and recover it, in one place, without reading logs. Everything else in the product supports that.

## How people solve this today

**They rely on the sender.** Each one behaves differently. Stripe retries for up to three days. Shopify stops after 8 failed tries. GitHub doesn't retry at all. Riya has to know all three rules, and next month five.

**They build a queue.** That keeps events safe, but a three-person team then has to build the retries, the history and the screen to look at it.

**They buy a webhook gateway.** Hookdeck, Svix and Convoy are good, and all of them can retry in bulk. Hookdeck comes closest to what I built: it groups failures into issues, alerts the team and retries them together. These tools describe the problem in terms of deliveries and endpoints, because they serve teams who run webhooks as infrastructure. Riya still has to work out which customers that means.

I start from her side. Home answers "is anything wrong, and what do I do?" before it shows anything else.

## What I added

An **Outage Report** that writes itself. When an app fails and comes back, it says when it was down, how many events and customers were caught, why they failed, how many recovered on their own and how many still need her. If any do, one button resends them.

I chose it because it is the message she needed that morning. Getting it right took more rules than I expected. For example, one bad order that keeps failing is not an outage, so it must not say the app is down.

I rejected:

- **An analytics dashboard.** Events per day doesn't help anyone at 8 am after an outage.
- **Checking Stripe for payments we never received.** It is useful, but it needs her API keys, and it only matters if this app was down too.
- **Login, teams and roles.** The brief allowed it, and it would have cost time the recovery flow needed.

## Look and feel

Calm. Riya opens this when something has gone wrong, so the page is warm and quiet, with large light headlines, thin lines and no charts. Green and red are used only for delivery status. Words are plain: "Gave up", "Resend", "100 events need you".

What I changed from the first version:

- Replaced a letter-shuffle animation in the menu with a plain hover.
- Added the state of each app to Home, because "is it working now?" is the next question after "what broke?".
- Dropped the theme switch. The app follows the device.
- Dropped a separate component showcase page that Riya would never open.

## What I'd build next

1. **A message when something needs her**, by email or Slack. Today she has to open the app to find out, and this is the biggest gap.
2. Login, before any real customer data goes in.
3. Pausing an app, so a planned deploy doesn't count as an outage.

I would know it worked if, after an outage, Riya recovers everything within five minutes of opening the app, and no customer tells her about a missed event before the product does.
