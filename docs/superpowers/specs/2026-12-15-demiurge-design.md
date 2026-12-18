# Demiurge: design

*15 December 2026. Approved by Justin with two changes: build locally first with Google Cloud later, and use a free AI model, not Claude.*

"Demiurge" is a working title: the old word for a god who shapes a world out of raw material.

Throughout, **[you]** marks something you decided. Everything else is my proposal, and you can change any of it.

## What it is

A small 3D world that never stops, ruled by a god whose mind is an AI model. The god conjures everything in it: land, sea, sky, weather, monuments, objects and effects. Small simple beings live there. You open a web page and watch.

A minute of it:

> Dusk, fog over bare ground. A small light drifts across it and stops. *"Too flat here."* The ground swells into a hill. Stone rises out of it piece by piece and becomes an arch. Rain starts and the wind picks up. The arch leans, then falls. A long pause. *"Wider at the base."* It begins again.

## Why

Watching it create is the point **[you]**. Every choice below is judged by one question: is this good to watch? How a thing comes into being matters as much as the finished thing.

## Goals

- Open the page and, most of the time, find something being made or something happening.
- Come back tomorrow and the world has changed, for reasons you can follow.
- The god reads as a character with intent, memory and regrets, not a random object generator.
- Our own engine: drawing, light, physics and weather **[you]**.
- Every stage is worth watching by itself.

## Not in this version

- Visitor input of any kind: no chat, prayers, votes or requests. Visitors are witnesses.
- Accounts, multiple worlds, sound, VR and time-lapse replay. The saved history makes replay possible later.
- Beings with AI minds. You chose simple ones.

## What would make it a failure

- **Arriving to a still world.** If visitors usually find nothing happening, it has failed.
- **A pile of random stuff.** Objects with no thread between them.
- **Any AI bill at all.**
- **Looking like a tech demo.** Correct physics with no mood.

## Decisions you made

| Decision | Choice |
|---|---|
| Your role | Spectator, watching it create |
| Lifetime | One world that never stops, the same for everyone |
| The AI's role | God of the 3D world |
| Inhabitants | Simple beings |
| Material | Living clay |
| Engine | Built by us |
| Where it runs | Your machine first, Google Cloud later |
| The AI model | Free to use, not Claude |

## Approaches considered

The main choice was what the world is made of.

1. **Assembled parts** (ordinary 3D models). Lightest to run, but land can't melt or crack, and creation looks like assembly.
2. **Blocks** (visible cubes). Anything can break, but it always looks blocky.
3. **Living clay** (smooth shapes in one continuous material). **Picked [you].** It's the only one where the act of creation looks like creation. It costs the most engine work, blurs thin details, and needs a fairly recent computer.

The other choice was where the world lives. A fresh world per visitor would need no server, but nothing would last, so you chose one lasting world **[you]**.

## How it fits together

```
 SERVER (your machine, cloud later)              BROWSER (one per visitor)
 +----------------------------------+            +-------------------------+
 | Mind    asks the AI what to do   |            | Copy of the world       |
 |   |                              |  changes   | Plays each act slowly   |
 |   v                              | ---------> | Draws land, light,      |
 | Gate    checks every instruction |            |   weather, beings       |
 |   |                              |  snapshot  | Follows the action, or  |
 |   v                              |  on joining|   lets you wander       |
 | World   clay, physics, weather,  | ---------> |                         |
 |         beings, clock            |            | Sends nothing that can  |
 |   |                              |            |   change the world      |
 |   v                              |            +-------------------------+
 | Archive saves state + history    |
 +----------------------------------+
```

- **TypeScript in both places**, so the rules of the world are written once and shared.
- **The server is the truth.** Browsers predict and draw. If a browser's copy drifts, the server resends that piece.
- **The world never waits for the mind.** If the AI is slow, down or out of budget, then weather, water, physics and beings carry on.

## The world

- **Size:** an island in open sea, about 128 m square and 48 m tall.
- **Clay:** a 3D grid with cells half a metre wide, split into 32-cell chunks. Each cell stores how far it is from the surface, and its material. That's about 6.3 million cells, or roughly 13 MB before compression.
- **Consequence:** anything thinner than about a metre blurs. Grass, sparks, rain and the beings are drawn separately, so they can be finer.
- **Time:** a world day lasts 200 real minutes, about 150 of light and 50 of night. That doesn't divide evenly into 24 hours, so visiting at the same time each day shows a different hour of the world. The god can lengthen or shorten days within limits.

### Physics

- Clay that loses its support breaks away and becomes a falling body with weight and spin. When it comes to rest, it melts back into the land.
- Each material has a strength. Overloaded or badly balanced structures lean, then fail.
- Wind and water push on loose things. Rain runs downhill, pools and slowly erodes soft ground.
- It should be believable, not engineering-grade.

### Light and weather

- Sun, moon and stars move with the world clock, with soft shadows, fog and glowing materials. Light is the main carrier of mood.
- Rain, snow, fog, wind, cloud and lightning. The god can summon any of them, and they also drift on their own between its acts.
- Lightning never flashes more than three times in a second, for viewers with photosensitive epilepsy.

### Decay

A world that never stops would otherwise fill up. Soft materials erode over days and hard ones over weeks. Abandoned places get overgrown. The god can dissolve or reuse anything, including everything.

## The god

### What it can do

The god sends instructions made from a fixed vocabulary, never code:

| Verb | What it does |
|---|---|
| **Shape** | Add, carve or blend clay from simple forms (ball, block, column, cone, ring, arch, path, mound), with repeats, scatter and roughness |
| **Substance** | Invent a material: color, shine, glow, strength, weight, translucence |
| **Conjure** | Make a loose object with weight, and optionally motion: drift, orbit, sway, spin |
| **Sky** | Sun color, stars, season, length of day |
| **Weather** | Summon, steer or end it |
| **Force** | Push, pull, lift, or change gravity in one place or everywhere |
| **Effect** | Particles and light: embers, mist, sparks, aurora |
| **Unmake** | Dissolve a thing, a region or the world |
| **Life** | Create beings, bless or afflict a place (stage 3) |
| **Name** | Name a place or thing, so it can be remembered |
| **Speak** | One short line that viewers see |

The **gate** checks each instruction for size, count, position and cost to draw. Bad ones are refused with a reason the god can read. A bad idea can make an ugly hill, but it can't crash the world.

### How it thinks

One thought produces one **passage**: up to 12 instructions with timing, unfolding over 5 to 10 minutes. This is what makes a free AI allowance enough, because one call buys minutes of watchable creation.

Before each thought it receives:

- **Its character and vocabulary.** These never change, so they're cached and cheap to resend.
- **The state of the world,** in words: time, weather, named places, recent changes, the beings.
- **A small picture** of the place it's attending to, if the model can see. The server draws this itself, without a graphics card. The written report has to be good enough without it.
- **What came of its last passage:** what stood, what fell, what was refused.
- **Its journal.**

### How it remembers

After each passage it writes a journal line: what it made, how it feels about it, what it wants next. Once per world day, older lines are condensed into a chronicle. It always reads the chronicle, the recent lines, and its current obsession or unfinished work. That thread is what stops the world becoming a pile of random stuff.

### Its character

Solitary, curious, proud of some things and ashamed of others. It speaks rarely and briefly, and never to the viewer. It's allowed to fail, abandon work and grieve. It begins in darkness with nothing, and nobody scripts its first act.

### Its rhythm

- It works by day in passages with pauses between, and rests at night while the world carries on.
- **It thinks more often when someone is watching.** With nobody there, it slows to about one thought every two hours. When someone arrives in daylight and nothing is underway, the next passage starts within a minute. Viewers aren't told, and neither is the god.
- **The allowance is paced.** Some of each day's thoughts are held back for later hours, so one long morning visit can't leave the evening with a sleeping god.

## The beings (stage 3)

- Up to 40 small glowing figures, drawn separately from the clay.
- They have simple needs: warmth, food, shelter and company. They wander, gather, light fires, hide from storms, age and die.
- They react to the god: they gather near its light, flee its anger, and leave stones at places that mattered.
- They can't reshape the land, apart from small fires and stone piles.
- The god sees them in its world report and may favor, test or ignore them.

## What the viewer sees

- The world fills the screen. No menus on arrival.
- The camera drifts to wherever the action is. Drag or use the keys to wander. After 30 idle seconds it returns to following.
- The god is a small light with presence. Its words appear near it, then fade. While it makes something it works from close beside it, pouring a stream of sparks into the rising clay, with a fading wisp behind it as it moves. Afterwards it drifts out and settles by the foot of its work, dimming. When it speaks it pauses and brightens.
- One quiet button opens the chronicle, where you can read what you missed.
- A browser that can't run it gets a still image, the latest chronicle entry and a plain explanation.
- With reduced motion turned on, the camera cuts gently rather than drifting, and lightning becomes a soft glow.

## Limits

**Machines.** 60 frames a second on your RTX 3050 Ti and 30 on your laptop's built-in Intel graphics, at 1080p. It uses WebGPU, which current Chrome, Edge, Safari and Firefox support, though Firefox coverage varies by system. Recent phones are a bonus, not a target.

**AI cost: zero [you].** The god runs on a free allowance. These are the options, checked on the providers' own pages on 15 December 2026:

| Model | Free allowance | Good | Catch |
|---|---|---|---|
| Gemini 4 Hydrogen (Google) | Free. The daily limit shows only inside your account | Can see pictures, long memory | Google may use what we send to improve its products |
| GPT-OSS 120B (on Groq) | 100 requests and 200,000 tokens a day, 8,000 tokens a minute | Open model, clear limits | Text only, and each thought has to be short |
| Qwen 3.8 27B (on Groq) | Same as above, counted separately | Open model, a different voice | Same as above |

- **Pick by rehearsal.** All three get the same scenes, and you judge them without knowing which is which.
- **Short thoughts.** Each is designed to fit in 7,500 tokens, prompt and answer together, so it works on all three. On Groq that allows at least 26 thoughts a day. That's roughly 2 to 4 hours of unfolding creation, and more if repeated text is discounted as Groq describes.
- **No way to be charged.** Use accounts with no payment card. The server counts requests and tokens and stops before the free limit. When the allowance is gone, the god sleeps until it resets.
- **Nothing private is sent:** only the world's report, its journal and the god's character.
- **Free offers change.** The model is a setting, not something built in. A second free model can step in if the first disappears, though its voice would differ.

**Why not run the model on your laptop?** Your graphics card has 4 GB of memory, which limits it to small models of around 4 billion parameters, and the world needs that same card to draw. Those models may struggle with building in 3D. It stays possible, because local tools can use the same connection, and it would be unlimited and private.

## Local first, Google Cloud later

**[you]** All three stages are designed, built and finished on your machine. Deploying is a separate piece of work with its own plan.

What that means now:

- One command starts everything: server, world and page. Nothing needs a cloud account. The AI is the only outside service, it's free, and the scripted god works without it.
- While your computer is off or asleep, the world pauses, then resumes where it left off. It only truly never stops once it's deployed.

Four rules keep the later move easy:

1. **One program, one data folder.** The whole world lives in that folder, so moving the world means copying it. A world born on your machine can carry on in the cloud.
2. **Settings come from the environment:** port, data folder, AI model, AI key, daily allowance. No paths or keys in code.
3. **Viewers can drop and rejoin at any time** without losing their place, because cloud connections get cut.
4. **It saves and stops cleanly when told to,** because cloud machines get restarted.

There's no cloud code, container or infrastructure until then. The likely fit is one small Compute Engine virtual machine with a persistent disk, because this is a single program that holds its world in memory. Cloud Run is built around copies that come and go. We'd check that choice when we get there, aiming for the free or cheapest size.

**One trap to avoid:** turning on billing for a Google project can move its Gemini key from free to paid. If the god uses Gemini, its key must live in a separate Google project with no billing.

## When things go wrong

| Problem | What happens |
|---|---|
| AI is down, slow, or declines to answer | The god is silent, the world carries on, and it tries again later |
| Nonsense instructions | The gate refuses them and tells the god why |
| Server restarts | Reloads the last save and replays what followed |
| World is wrecked or corrupted | Restore any daily backup. Once deployed, backups are also kept off the server |
| It writes something you don't want public | An owner-only control pauses the god, hides a line or rolls back a day |

Viewers can't send the world anything, so nobody can steer the god through the page. The AI key stays on the server.

## Build order

**Stage 0: prove the two big risks, in throwaway code**

1. Does clay rising out of the ground look godlike, at full speed, on your laptop?
2. Given the vocabulary, does the AI make things worth looking at?

If either answer is no, we stop and rethink before building more.

**Stage 1: Genesis.** Clay, light, sky, sea, simple weather, the god, its journal, the viewer, saving and the daily allowance.
*Done when* it runs for a week on your machine, resuming cleanly after sleep and restarts, at no AI cost, and you want to keep checking on it.

**Stage 2: Consequences.** Collapse, loose objects, erosion, running water, storms that do damage, the chronicle.
*Done when* something the god made gets destroyed and what it does next makes sense because of it.

**Stage 3: Life.** The beings.
*Done when* you can describe something that happened between the god and them, without anyone having scripted it.

Each stage gets its own plan. All early work happens in rehearsal worlds. The real genesis happens once, when you say so, either on your machine or after deploying.

**After that: deploy to Google Cloud,** with its own design and plan.

## How we'll know it works

- Automatic tests for the parts with right answers: shaping clay, support and collapse, the gate, the daily allowance, save and restore.
- A scripted god that replays recorded thoughts, so building and testing the engine uses none of the free allowance.
- A fast-forward mode that runs weeks of world time, to catch clutter, slowdowns and dead worlds.
- Your eye, on the rehearsal worlds. Mood can't be tested automatically.

## Left to the builder

- How the clay surface is turned into something drawable, and whether that runs on the processor or the graphics card.
- The collapse and water methods, as long as they're believable and within the speed limits.
- File layout, message format and storage.
- The exact wording of the god's character, tuned in rehearsal with you.

It lives in its own repository, not in the website's.
