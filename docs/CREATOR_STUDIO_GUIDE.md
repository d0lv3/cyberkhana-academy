# CyberKhana Academy — Creator Studio Guide

The Creator Studio (`/creators`) is where creators and admins author everything students see
in the Academy. This document explains how the Studio is structured, what every content type
is made of, and exactly what each field needs before the content is ready to publish.

> **Access**: the Studio is visible only to accounts with the `creator` or `admin` role.
> Admins promote members from **Members** (`/admin/members`).

---

## Table of Contents

1. [How the Studio is organized](#1-how-the-studio-is-organized)
2. [Concepts shared by every content type](#2-concepts-shared-by-every-content-type)
3. [Networking Lesson](#3-networking-lesson)
4. [Programming Content (modules & concepts)](#4-programming-content)
5. [Module (standalone) & OS Module](#5-module-standalone--os-module)
6. [Labs](#6-labs)
7. [Learning Path](#7-learning-path)
8. [Markdown reference](#8-markdown-reference)
9. [Where published content appears](#9-where-published-content-appears)

---

## 1. How the Studio is organized

The Studio has its own sidebar, with Home, one page for each content type you may write,
and Feedback. **Back to Academy** at the top leaves it. On a phone the same links sit in a
row under the header.

- **Home** (`/creators`) opens on your work: the draft you touched last with what it still
  needs, a **Needs you** list, and everything you have written, by status, type or search.
  **Create** starts something new.
- **Each content type** has a list that works the same way for all of them: **Mine**,
  **Shared with me**, and for admins **Built-in** and **Everyone**. Each row opens its editor, and
  the three dots at the end of a row publish, unpublish or delete it. **Share** lets another
  creator edit everything you have of that type.
- **Every editor** has the same bar at the top: where you are, the title, its status, whether
  it is saved, the language you are writing in, **Preview**, and **Publish**.

| Content type | Editor route | What it is |
|---|---|---|
| Networking Lesson | `/creators/networking/new` | Markdown explainer, with an optional interactive packet-flow simulation (+ optional quiz) |
| Programming Content | `/creators/programming` | Modules and lesson/challenge concepts inside a language (Python, C, C++, Rust, Bash) |
| Module | `/creators/modules/new` | Standalone chapter/section module for the Modules hub, with optional hands-on labs |
| OS Module | `/creators/os-modules/new` | Same structure, surfaced in OS Fundamentals |
| Learning Path | `/creators/paths/new` | An ordered curriculum built from existing published content |

---

## 2. Concepts shared by every content type

### Lifecycle status

Every item carries one of three statuses, shown under its title in the editor:

| Status | Who sees it |
|---|---|
| **Draft** | Only you (in the Studio) |
| **In Review** | Only you — marks it as submitted for approval |
| **Published** | Every student, everywhere the type surfaces |

**Publish** opens a short checklist. What is required has a **Fix** button that takes you to it,
and the item cannot go out until those are done. What is optional is only pointed out. From the
same checklist you can choose **Send for review** instead. To take something down, press its
status and choose **Unpublish**: it becomes a draft again and nothing is lost.

### Saving

- **A draft saves itself** shortly after you stop typing. There is no Save button.
- **Something published never changes while you type.** Your changes are kept on your device, and
  learners see them when you press **Update**. If you leave first, the Studio asks whether to
  update, keep editing or discard.
- **The line under the title** says where things stand: saved, not live yet, or waiting for the
  connection.

- **If an item changed somewhere else** after you opened it (another tab, another device, or a
  collaborator), the Studio asks which version to keep. It never overwrites the other one by itself.
- **If a save is refused**, the Studio says why. Your version stays in the tab until you fix the
  problem or go back to the saved one.
- **Unsaved work is backed up on your device** until the server has it. If you close the tab first,
  your next visit offers it back.
- **Earlier versions are kept on the server**: up to 20 for each item, for up to 90 days, and one
  more whenever an item is deleted or cut to less than half its size. There is no screen for them
  yet, so ask an administrator to bring one back.
- **Size limits:** one item can be up to 4 MB, and one content type up to about 14 MB in total.
  Images pasted straight into lesson text are refused above 256 KB in one item, so upload images as
  files instead.

### Bilingual fields

You write in one language at a time. The **English / العربية** switch at the top changes every
field at once, and the button beside it shows the other language under each field while you
translate. What has no translation yet is marked, and learners see the other language there.

**English is required** in networking lessons, programming content and learning paths, where it
also makes the link. A module can be written in English, in Arabic or in both: choose under
**Languages** in its Details.

### Slug

- Auto-generated from the English title: lowercase, `a–z 0–9 -` only, max 60 chars
  (e.g. *"IP Addressing & NAT"* → `ip-addressing-nat`).
- Editable while creating; avoid changing it after publishing — it is the lesson's URL.

### Markdown input

Write or paste markdown directly, or use **Upload a file** to bring in a `.md`, `.markdown` or
`.txt` file (its content replaces the field).

There is also an **Insert image** button: uploads a PNG/JPEG/WebP/GIF (max **2 MB**) to the server
and inserts `![name](url)` at your cursor. SVG is not accepted.

**Preview** opens **What learners see** beside the form. It uses the same renderer as the
student page, so there are no surprises.

### Quizzes (where available)

Multiple-choice questions with **2–6 options** and exactly **one correct answer**
(click the circle to mark it). Options are **shuffled for every attempt**. Blank
questions/options are silently dropped on save.

---

## 3. Networking Lesson

*Editor:* **Details**, **Lesson** (text and quiz) and **Simulation** (builder and live preview).

The simulation is **opt-in**. A new lesson starts without one, and the Simulation
tab offers a single **Add a simulation** button; **Remove the simulation** above the
builder takes it out again. A lesson with no simulation is a normal lesson: students read it
full width, with no side panel and no Content/Simulation tabs on mobile.

### Details and Lesson fields

| Field | Required | Notes |
|---|---|---|
| Title (EN) | ✅ | Generates the slug |
| Title (AR) | recommended | Shown to Arabic users |
| Description (EN/AR) | recommended | Card text on the Networking page |
| Slug | auto | URL: `/fundamentals/networking/lesson/<slug>` |
| Order | ✅ (default 100) | Position in the lesson list, and the order the in-lesson **Continue** button follows |
| Est. Minutes | ✅ (default 10) | Shown on the lesson card |
| Tags | optional | Up to ~5 shown on the card |
| Markdown Content | ✅ (English) | Bilingual, and the preview follows the language you are writing in. Arabic is optional and falls back to English, so English is the one you cannot skip. The reading pane takes the whole screen when the lesson has no simulation, and students can drag the divider or minimise the simulation when it has one |
| Lesson Quiz | optional | **With** a quiz: students must score ≥ 70 % to complete the lesson. **Without**: they finish it with the "Complete and continue" button |

### Simulation tab (the builder)

**Labels in EN / العربية** sits at the top of the builder and retargets *every*
text box below it at once, rather than each field carrying its own pair of
inputs. Lay the topology out in English, switch to العربية, and make a second
pass over the same form; the live preview follows the tab you are on. On the
Arabic tab an untranslated box shows its English greyed out as the
placeholder, so the gaps are visible without switching back to check.
Everything a student reads is covered: device labels and sublabels, zone
labels, connection labels, step titles and descriptions, and packet labels.
IP addresses are not, since an address is the same in every language.

| Section | What you define |
|---|---|
| **Devices** | The nodes. Type (`pc`, `laptop`, `server`, `router`, `switch`, `firewall`, `cloud`, `dns-server`, `phone`), label, IP, optional sublabel, and X/Y position (0–100 grid — you can also drag devices in the live preview to set defaults) |
| **Network Zones** | Labeled background regions (e.g. *HOME NETWORK*, `192.168.1.0/24`), with tint color and X/Y/W/H |
| **Connections** | Edges between devices: from → to, optional label, solid or dashed |
| **Steps** | The story. Each step has a title, a description, optional highlighted devices, optional notes above devices, and **packets** (from → to, label like `GET /`, and a color) |

**Packet color convention:** Neon `#9fef00` = request · Green `#00a859` = response ·
Gold `#f3a43a` = highlight · Red = blocked/refused.

**How packets travel.** A packet follows the cables. If you send one from the
laptop to the web server, it goes through the router and firewall between them by
itself, so one packet is enough and you do not need one per hop. If nothing
connects the two devices it flies straight across on a dotted line.

**When packets leave.** A reply waits for the packet it answers, and a relay waits
for the packet it passes on. Packets with nothing to wait for leave together, so a
broadcast looks like one. To decide it yourself, open the packet's options.

**Outcome, timing and contents** on each packet holds the optional parts:

| Field | What it does |
|---|---|
| Outcome | *Delivered*, or *Dropped at* a device on the way. A dropped packet stops there and the device is marked. Red alone never drops a packet: a red reply is still delivered |
| Leaves | Automatic, with the packet above, or after it |
| Line under the packet | A short line that travels with it, like `dst: 93.184.216.34` |
| Inside the packet | Name and value pairs (`Destination port`, `443`). Students see them by clicking the packet, next to where it came from, where it went and what became of it |

If a step highlights no devices, the devices light up as packets reach them.
Autoplay stays on a step long enough to watch it and to read its description.

### Importing a simulation (and having an AI agent write it)

**Import** at the top of the builder takes a simulation as a JSON file. It works in
networking lessons and in labs. The quickest way to get one is to ask an AI agent:

1. Press **Import**, write what the simulation should show, and press **Copy
   instructions**. They describe the whole format, with an example.
2. Paste them into any AI agent. It answers with a file, or with text you can copy.
3. Choose the file, drop it, or paste the answer, even with a sentence around it.
   If something is wrong, every problem is listed with its place in the file.
   **Copy for your AI agent** gives you that list to paste back.
4. Import, play every step in the preview, and save. **Undo import** puts back
   what was there before.

To change a simulation you already have, tick **Start from the simulation I have
now** before copying the instructions. **Export** downloads it as the same kind of
file.

| Good to know | |
|---|---|
| Positions | Leave them out. The Studio places the devices and draws the zones around them, and you can still drag anything afterwards. A file that has an `x` and a `y` for every device keeps them |
| Size | 3 to 8 devices read best. The Studio can place up to 21, but names start to overlap above 12 |
| Languages | Any text can be plain, or `{ "en": "...", "ar": "..." }`. The import tells you how many texts have no Arabic |
| Checking | The import checks that the file is complete and consistent. It cannot check that the lesson is true, so read ports, message order and the Arabic yourself before publishing |

### Publish checklist

- [ ] English title
- [ ] English markdown body (Arabic optional; Arabic alone is refused, because
      every fallback in the app runs towards English)
- [ ] **At least one simulation step**, if the lesson has a simulation at all
      (publishing is blocked on a simulation with no steps; turn it off to publish
      a prose-only lesson)
- [ ] Devices positioned sensibly inside their zones
- [ ] Quiz added if you want completion to be earned, not self-claimed

---

## 4. Programming Content

Programming content lives *inside a language* (**Python, C, C++, Rust, Bash**, or one
added in the Studio). Two levels:

### 4a. Programming Module

A module is a folder of concepts (e.g. *"Control Flow"*).

| Field | Required | Notes |
|---|---|---|
| Title (EN/AR) | EN ✅ | |
| Description (EN/AR) | recommended | Shown on the language page |
| Slug | auto, **locked after creation** | Concepts attach to it |
| Order | ✅ | Position among the language's modules |

### 4b. Programming Concept (lesson or challenge)

| Field | Required | Notes |
|---|---|---|
| Title (EN/AR) | EN ✅ | |
| Slug | auto | URL: `/fundamentals/programming/python/<module>/<slug>` |
| Order | ✅ | Position inside the module |
| Type | ✅ | `lesson` (reading + sandbox) or `challenge` (graded by tests) |
| YouTube video | optional | Its link or its ID, e.g. `dQw4w9WgXcQ`, the same field as on a module section. A pasted link is cut down to the ID. Works on lessons and challenges, plays above the text, and shows in both previews. One video serves both languages |
| Video length in minutes | recommended with a video | Students earn XP for watching. Without a length, the video counts as 4 minutes |
| Markdown Content | ✅ to publish (unless a video-only lesson) | Templates available: **Lesson template** / **Challenge template** insert a ready structure, with examples in the lesson's language |
| Starter Code | ✅ to publish | What appears in the student's editor |
| Test Cases | ✅ for challenges | Each case = **stdin** (what the program receives) + **expected output** (exact match). Multiline supported |
| Hints | recommended | Revealed one at a time by the student |
| Solution Code | ✅ for challenges | **Run the solution** runs it against your own tests in the browser. It has to pass before the challenge can be published. Learners who give up can see it |

**Editor tabs:** *Details*, *Lesson* (or *Challenge*) and *Code* (or *Code and tests*).
**Try it as a learner** opens the real coding environment, so you can solve your own
challenge before publishing. Changing the solution or a test means running it again.
A concept can move to another module only while it is not published, because learners'
progress is kept under its module.

**How completion works:** lessons complete via the **Complete & Continue** button;
challenges complete when the student's code **passes all test cases**.

**How a test is marked:** the output must match exactly, and the program must not crash or
run out of time. Compiler warnings, and what a Python or Rust program writes to its error
stream, show under *Messages* and never fail a test. In C and C++ the error stream is part
of the output.

> C++ `throw` ends the program here, and `try` and `catch` do not work yet. Leave exceptions
> out of C++ lessons.

### Publish checklist (hard blocks shown by the editor)

- [ ] English title
- [ ] Markdown content, or a video. A challenge needs its instructions in writing either way
- [ ] Starter code
- [ ] Challenges: at least one test case
- [ ] Challenges: a solution that passes every test
- [ ] Recommended: hints written

> **Run the solution** works in every language, through the same runner a student's page
> uses. In C, C++ and Rust the first run downloads the compiler, so it takes longer.

### Writing for Rust

Rust runs in the student's own browser, through Miri, the Rust compiler's own interpreter.
Compile errors are the compiler's real messages. What to know when you write for it:

- **It is Rust from June 2024, edition 2021**, with the standard library and no other
  crates. `if let` joined with `&&` is newer than that, so it does not compile.
- **The first Run downloads about 42 MB**, once per device. After that a small program
  takes well under a second.
- **It is much slower than compiled Rust.** Plan for loops of tens of thousands of steps,
  not millions. A run is stopped after 20 seconds.
- **Input works** through `std::io::stdin()`. Give the lesson a sample input, or a
  challenge its input per test.
- **Only `println!` and `print!` are compared with a test's expected output.** Compiler
  warnings and `eprintln!` show under *Messages* and never fail a test. A panic, or
  returning `Err` from `main`, does.
- Threads, channels and `thread::sleep` work. Files cannot be written, and there is no
  network.

---

## 5. Module (standalone) & OS Module

Both use the same editor and the same structure: **Chapters → Sections**
(mirroring the Linux course's course → modules → lectures division).
The difference is only *where they surface* (see §9).

### Module details

| Field | Required | Notes |
|---|---|---|
| Title (EN/AR) | EN ✅ | |
| Description (EN/AR) | recommended | Card text |
| Slug | auto | URL: `/fundamentals/module/<slug>` |
| Category | ✅ | **Offensive**, **Defensive**, or **General** — shown as a colored tag on the tile and used by the Modules-hub category filter (defaults to General) |
| Difficulty | ✅ | Beginner / Easy / Medium / Hard / Expert — shown on the tile |
| Est. Hours | ✅ | Shown on the tile |
| Accent color | ✅ | Tints the tile's fallback background when no cover image is set |
| Cover Image | optional | Upload a PNG/JPEG/WebP/GIF (max **2 MB**). Fills the square module tile; without one the tile falls back to an accent-tinted gradient |
| Authors | auto | You are always the first author, under your account's name and picture. Add up to 9 more people who made it with you by their username; each must be a creator or an admin. Everyone named appears on the module's card and page, and it is listed on each one's profile (programming modules are not listed on profiles). This is credit only: to let someone edit the module, use **Share** on the list page. Programming modules, networking lessons and networking units have the same field |
| Tags | optional | |
| "Also show on Modules page" | OS modules only | Toggle to surface the OS module in the Modules hub too |

### Structure (the heart of the module)

The editor has three tabs: *Details*, *Lessons* and *Labs*. Under *Lessons*, the outline is on one
side and the lesson being written is on the other. The three dots beside a chapter or a lesson
move or delete it. **Preview the whole module**, in the menu at the top, opens it in the viewer
learners use.

- **Chapters** — named groups, reorderable. At least one.
- **Sections** — the lessons students actually open. Each one has:

| Section field | Required | Notes |
|---|---|---|
| Title | ✅ | Shows in the course sidebar |
| Subtitle | optional | Secondary line in the viewer |
| YouTube video | optional | Its link or its ID, e.g. `dQw4w9WgXcQ`. A pasted link is cut down to the ID. Embeds above the markdown |
| Markdown Content | ✅ (unless video-only) | The section body |
| Section Quiz | optional | MCQs gated at the end of the section; counted in the module's quiz total |

Reading time per section is estimated automatically (~180 words/min, +4 min if there's
a video). The module's content type badge (Video / Text / Mixed) is derived from what
the sections contain.

### Publish checklist

- [ ] A title in the module's main language
- [ ] **At least one lesson**
- [ ] Every lesson has text or a video
- [ ] Quizzes on sections that deserve a knowledge check

> Standalone modules are free-topic — web security, cryptography, forensics, anything.
> Use **tags** to describe the subject. The **Category** (Offensive / Defensive / General)
> is a coarse classification students can filter by on the Modules hub.

---

## 6. Labs

A lab is the part of a module students **do** rather than read. Almost none of it
runs on this platform: the work happens on a room somewhere else, a VM, a CTF box.
What the Studio owns is the brief, the way in, the files students need, and the
record that they finished. A network simulation is the one exception, and runs
inside the page.

Labs live on the **Lab** tab of the module editor, next to Details and Structure.
A module without one is a normal module; the tab shows a count when it has any.

### Where a lab appears

A lab is a **stop in the course sidebar**, not a separate screen, so students reach
one by working through the module. Two placements:

- **At the end of the module** — the lab gets its own "Lab" group after the last chapter.
- **After a section** — the lab sits inline, right below that section.

Delete the section a lab was pinned to and the lab moves to the end rather than
disappearing with it.

### Lab fields

| Field | Required | Notes |
|---|---|---|
| Lab title | ✅ | Shows in the course sidebar, like a section title |
| Minutes | ✅ | The estimate students see, and the sidebar duration |
| Where it appears | ✅ | End of the module, or after a chosen section |
| Before you start | optional | What to have ready, e.g. "Wireshark and a free TryHackMe account" |
| What they'll do | recommended | Objectives students tick off while working. On a link-out lab this is the only thing in the page they touch |
| The brief (EN/AR) | recommended | The task, in markdown. Bilingual like every lesson body |
| Where the lab runs | optional | Links out. The **first becomes the main button** |
| Files students download | optional | Attachments, max **25 MB** each |
| How it gets marked done | ✅ | A finish button, or flags |

### Links

`https://` addresses only. Students always see the **host** a link leads to
(`tryhackme.com`) under the button before they click, and the link opens in a new
tab. Anything that is not http or https is dropped when the module is saved.

### Files

Accepted: `pdf, zip, gz, tar, txt, md, csv, json, log, pcap, pcapng, cap, yaml,
yml, conf, sh, py, sql, ovpn`. Everything is served as a forced download and never opens
in the page. Host a VM image somewhere else and add it as a link instead: a
multi-gigabyte `.ova` does not belong on the app server.

### Completion

- **A finish button** — students say when they are done. Nothing is verified, and
  the page does not pretend otherwise.
- **Flags** — one or more values students extract from the lab environment. Add as
  many as the lab needs; each has a prompt, the expected answer, an optional hint,
  and an optional case-sensitivity toggle. Getting **all** of them right finishes
  the lab, with no second button to press.

> Flags are checked on the server, one at a time, against answers a student's
> browser is never sent. A lab's flags are still the same for everyone who takes
> it, so they can be passed around: fine for a lab, and the reason a path's final
> exam (section 7) deals its questions afresh for every attempt.

### Network simulation

The same builder the networking lessons use, on the lab. Use it when a topic is
better shown than described: packets moving through a topology, a handshake step
by step. It renders in the lab page with a full-screen toggle.

### The preview beside the form

The right-hand column of the Labs tab is not a mock-up, it is the same lab page
students get, rendering live as you type. What you see there is what they see.

### Publish checklist

- [ ] A brief, or objectives, or both. A lab with only a title is dropped on save
- [ ] Every link tested and reachable
- [ ] "Before you start" mentions any account or tool the lab assumes
- [ ] Flag answers match exactly what the environment produces
- [ ] Placement makes sense: after the section that teaches what the lab practises

---

## 7. Learning Path

A path sequences **existing published content** into a guided curriculum. It contains no
content of its own — only ordered references.

| Field | Required | Notes |
|---|---|---|
| Title (EN/AR) | EN ✅ | |
| Description (EN/AR) | recommended | "What will a student achieve?" |
| Slug | auto | URL: `/paths/<slug>` |
| Difficulty | ✅ | |
| Est. Hours | ✅ | Total for the whole path |
| Accent color | ✅ | |
| Tags | optional | |
| **Steps** | ✅ at least one | Pick from the catalog (searchable): OS & standalone modules, networking lessons, programming modules. Reorder with ↑/↓ |

The editor has three tabs: *Details*, *Steps* and *Exam and certificate*. **Preview** shows the path as
learners see it.

**How it behaves for students:** they enroll, each step lights up automatically when its
underlying content is completed (finishing a lesson anywhere counts), and a Continue
button jumps to the first incomplete step. If a step's content is later unpublished, the
step shows as *Unavailable* instead of breaking.

### Final exam

A path can end in a **final exam**, set in the path's own settings, under the step
builder. It shows as the last stop of the path. It opens only to a student who has
finished every step, it is sat against the clock, and it is marked on the server.

Setting one takes the **Exams and certificates** permission, which an admin grants.
Without it the card is locked, and a path that already has an exam keeps it untouched
when you save.

| Setting | Default | Notes |
|---|---|---|
| Pass mark | 70% | A share of the exam's points, from 50 to 100 |
| Time limit | 30 minutes | Up to 7 days, for a practical exam worked at over several sittings. The clock does not stop when the page is closed |
| Wait before a retake | 24 hours | 0 for none |
| Attempt cap | none | Leave empty for as many attempts as it takes |
| Opens / Closes | none | An optional window attempts may start in |
| Paused | off | No new attempts, for instance while a target is down. Attempts already running carry on |
| Exam rules (EN/AR) | optional | Markdown, shown before the clock starts under the standard rules every exam carries |

An exam is built from **sections**:

- **Theory** is a bank of questions. Every attempt gets them in a new order, and if you
  set *Questions dealt per attempt* lower than the bank, a new selection too. Write more
  than you deal, and a retake is not the same paper twice.
- **Practical** is a scenario: a **brief** in markdown, **targets**, **links**, **files**,
  and the **tasks** answered from them. Use it for a pentest (a target to attack) or an
  investigation (a capture or logs to analyse, with no target at all).

A practical section can be written in several **versions**, each with its own target,
files and answers. Each attempt is dealt one at random, so an answer passed between two
students is likely to be for the wrong version.

**Tasks** come in three kinds, each worth the points you give it:

| Kind | Marked how |
|---|---|
| Multiple choice | One correct option of 2 to 6. Options are shuffled per attempt |
| Written answer | Typed, marked ignoring case and extra spaces. No hint of its length is shown |
| Flag | Typed, marked exactly unless you leave *Case matters* off. Shows `khana{...}` or your own hint in the empty box |

*Examines* ties a task to one of the path's steps. A student who gets it wrong is told
which steps to go back over. They are never shown which answers were right.

**Targets** are addresses: an IP, a range such as `10.10.20.0/24`, or a hostname, with an
optional port. The Academy shows the address once the attempt starts and never connects
to it: nothing here runs a lab, so the target has to be something you host.

> **Only an admin can set or change a target address**, and has to tick that CyberKhana
> controls it or has permission to have it tested. Students are told to attack exactly
> what is written there, so a mistyped address sends them at a stranger's machine.

Editing a live exam is safe: an attempt keeps the questions and answers it started with,
so a change reaches only attempts started after it. The editor says how many attempts
are in progress. If you are changing what a target answers, wait until none are.

Below the editor, once students have sat the exam, **How the exam is going** shows the
pass rate, the average score, and the tasks most often got wrong, which is how a broken
question shows itself. It shows no names. An admin can also see each attempt, cancel one
that should not count (the target was down), and read problems students reported.

### Certificate of achievement

Switch it on in the same settings and a student who passes the final exam can claim a
**certificate**. It is one standard sheet for every path, and only the printed title is
yours to set (it defaults to the path's English title). The sheet is in English for
everyone.

The student confirms the name to print when they claim it. From then on the certificate
has a **public page** that anyone holding the link can open, which is how it is verified.
An admin can withdraw a certificate or correct the name on it.

A certificate needs an exam, and an exam that awards one must ask at least 5 tasks per
attempt.

### Publish checklist

- [ ] English title + description
- [ ] Steps ordered from fundamentals → advanced
- [ ] Every step's content is itself **published** (unpublished steps appear locked to students)
- [ ] Estimated hours roughly match the sum of the steps
- [ ] If there is a final exam: every task has a prompt, an answer and its points, and every target is confirmed. The editor names what is missing, and the path will not publish until it is fixed
- [ ] A practical exam's target is up, reachable the way the brief says, and holds the flags the tasks ask for

---

## 8. Markdown reference

All markdown fields support GitHub-Flavored Markdown, rendered identically everywhere:

````markdown
# Lesson title          ← one H1 at the top
## Section heading      ← main structure
### Sub-heading

**bold** · *italic* · `inline code`

- bullet lists
1. numbered lists

> Blockquotes for callouts / important notes

| Tables | Work |
|--------|------|
| yes    | ✅   |

```python
# fenced code blocks with language tag
print("hello")
```

![diagram](https://...)   ← or use the Insert Image button
````

Conventions that keep lessons consistent:

- One `#` H1 at the top, then `##` for sections.
- Code blocks always carry a language tag (`python`, `rust`, `bash`, `text`).
- Use blockquotes for warnings/notes, not bold paragraphs.
- Images: prefer **Insert Image** (uploads to the Academy) over hotlinking external sites.
- Code and IPs render left-to-right automatically, even in Arabic UI.

---

## 9. Where published content appears

| Type | Student surfaces |
|---|---|
| Networking Lesson | Fundamentals → Networking (list) · dashboard counts · path catalog |
| Programming Module/Concept | Fundamentals → Programming → Python · "Jump back in" · path catalog |
| OS Module | Fundamentals → Operating Systems (+ Modules hub if toggled) · path catalog |
| Standalone Module | Modules hub · path catalog |
| Lab | Inside its module, as a stop in the course sidebar. Modules with one carry a **Lab** badge on their tile and answer the Modules hub's "Has a lab" filter |
| Learning Path | Paths page → path detail with enrollment & progress |

Everything published also feeds the dashboard's totals, XP, and progress bars.
