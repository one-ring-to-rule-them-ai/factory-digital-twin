# Agent architecture

We do not build an agent. We build the world it works in.

The agent is Claude Code. This app is its environment: the saved work, the
commands to see and change it, and the manual for doing the job. The app has no brain of its own. When a smarter model comes
out, the product gets better on its own.

> **This app:** <what it is, who uses it, what they produce>

## The picture

```
Browser
├── Screens ───────────────────────────┐   show the work, send ops
└── Agent panel                        │
      │                                │
Agent service                          │
one Claude Code per conversation       │
      │                                │
Doors (commands the agent runs)        │
      │                                │
      └──────────── Ops ───────────────┘   the same code for hand and agent
                     │
                Saved truth
```

- **The app:** accounts, saved work, screens.
- **Claude Code:** reads the skills, runs the doors, looks at the results and
  decides the next step. Nothing in the app changes how it thinks.
- **Agent service:** a small program that starts Claude Code for a conversation
  and shows it as a web page. It knows almost nothing about the product.
- **Panel:** the service's page, framed inside the app. The screen owns the
  work; the panel owns the conversation.

## Layers

The edges are hard and the insides are soft. Models make code cheap; what lasts
is customers' saved work, stable doors and honest proof.

| Layer | Holds | How it changes |
|---|---|---|
| **1. Saved truth** | What people declared | Protected most; an engineer's yes |
| **2. Doors** | Ops, and what the agent can read and see | On purpose; an engineer's yes |
| **3. Checks** | What compares the result with the truth | Measured and improved |
| **4. Engine** | What turns saved truth into results | Free to rewrite, judged by results |
| **5. Skills and screens** | The manual, chat, studios | Free to change, kept thin |
| **Platform** | Deploy, server, sign-in | Engineers only |

## Saved truth

- Store what people declared. Anything derived can be deleted and rebuilt.
- Keep one fact in one place.
- Where a result needs authored choices, such as layout or wording, store a
  small program or declaration. The agent writes it, the app runs it in a
  sandbox, and a person edits the same thing by hand.
- When a saved format must change, upgrade all the data once, tested on a copy,
  instead of keeping old-format code.

## Doors

A door is a command the agent runs in its shell. Doors are its hands and eyes.

```bash
python -m app.describe                            # what ops exist, and their fields
python -m app.look <id>                           # read it
python -m app.look <id> --apply ops.json          # try it on a copy, see the result
python -m app.look <id> --apply ops.json --real   # change the real thing
```

- **Every change is an op:** a name plus declared fields. A button sends the
  same op the agent sends.
- **The agent composes.** It writes op files, and scripts that generate hundreds
  of ops, so a big job needs no special workflow in the app.
- **A copy is the default.** Only `--real` changes live work.
- **The account comes from the environment.** The agent never names an owner.
- **Answers carry data and pictures:** a short digest, detailed files, and a
  rendering of what the user will see. A command that succeeded has not proved
  the result is right.
- **A refusal says what is wrong and what to do next.**
- **Every op is logged,** with whether a person or the agent made it.
- **A door and the skills and docs that use it change in the same PR.**

## Feedback

- Only hard limits refuse, such as physics or the law of the domain. Everything
  else reports, and the agent or the person decides.
- Checks compare the result with the truth and report what they find. A check
  can find what is wrong but cannot prove something is right. An expert signs
  that off.
- The environment fixes nothing quietly and guesses nothing.

## Knowledge

- **Skills** live in the repo and hold only what a model cannot work out alone.
  They shrink as models improve.
- **Memory** is per account. The user can read and edit it, and writing to it
  asks for approval.
- **The product is ours and the same for everyone.** Each customer's own way
  goes in their account, never in the code.

## Agent host

- Run Claude Code headless, one per conversation, in that account's folder.
- Run the service as its own Linux user, separate from the app.
- Give each account one folder for its sessions, memory and scratch files.
- The app signs a token (user, project, expiry) and the service verifies it, so
  the service needs no login of its own.
- Start Claude Code with only the environment it needs.
- Allow the doors and basic file commands. Deny git, ssh, curl, sudo and package
  installs. The app's code is read-only; writes stay in the account's folder, in
  Claude Code's sandbox, and an account cannot read another's folder.
- Stop for approval on what outlasts the job, such as memory. A live change
  needs no card: the user sees the result.
- Heavy jobs go through a queue with a limit and a timeout, so one job or one
  big customer cannot block the site or the other chats.
- After a live change, tell the screen to refresh. Also poll a revision counter,
  so changes from a terminal show up too.
- The model is one setting.
- Authenticate with an API key or a cloud provider, not a Claude.ai login.

The cost of this design is depending on one vendor's runtime. Doors stay plain
commands, so another agent could use them.

## Build order

1. **Saved truth:** the smallest declared model.
2. **First door:** look, and apply on a copy. Drive it with plain Claude Code on
   a laptop, with no screens.
3. **First skill:** do a real job, then write down what the model could not work
   out.
4. **A real expert does a real job.** Read the whole session.
5. **Agent service and panel.**
6. **Screens** for reviewing and editing by hand.

Doors come first because the loop of look, act, check and fix is what carries
the value. Everything else depends on it.

## How it improves

- **Sessions are the ground truth.** After a real session, list where the agent
  stumbled, guessed, asked, or did something twice.
- **Sort each one.** If every user would hit it, fix the product. If it is one
  customer's way, it goes in their memory.
- **The same mistake twice** becomes a rule, a test or a check.
- **Keep a fixed set of real examples.** Compare them before each release and
  each model switch. Any change nobody asked for is a bug.
- **Test on copies** in a test account, never in a customer's account.
- **Use it like a user** in a real browser before calling something ready.
- **Agents build fast; an engineer reviews before production.** Agents also
  review, against a written page of product rules.

## Mistakes already paid for

These come from our first product, Buildable.

- **An agent inside the app.** Two agents with their own prompts and verb lists
  drifted and were deleted. There is one agent path.
- **A clever environment.** Hidden smartness limited the agent and added
  machinery.
- **One heavy job blocking everyone.** Add the queue before it happens.
- **A test site on the production database.** Give development its own database
  from day one.
- **Checks nobody measured.** Run them on work an expert approved and on bugs
  they reported, to see what they really catch.
- **An approval click on every change.** It slowed people down. Show the result.
- **Rules that only lived in people's heads.** Write them down early, before
  agents build on the wrong idea.

## Decide for this app

1. What is the saved truth, and what is derived from it?
2. What is the end product, and who signs it off?
3. What are the first doors: how does the agent see the work and change it?
4. What are the hard limits that refuse, and what only advises?
5. What is core, so that it needs an engineer's yes before it changes?
6. Which real examples form the fixed set?
