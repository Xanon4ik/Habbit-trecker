# HabitTracker

A free, browser-based habit tracker built with **HTML, CSS, and JavaScript**. It is a Progressive Web App (PWA), so you can install it from a supported browser and use it offline after the first visit.

## Features

- Build and quit habits, with streaks, completion rates, notes, and calendars.
- Start with an empty list and add habits using the centered **Create new habbit** prompt and **+** button.
- Store habit data in this browser on this device. No app account, password, paid hosting, or server is required.
- Install from the browser on a laptop when **Install App** appears. On iPhone, use Safari's **Share → Add to Home Screen**; on Android, use Chrome's **Install app** option.

## Data and devices

Habit data stays in the browser's local storage and is not uploaded to GitHub. Each device has its own list, so changes do not automatically sync between a laptop and a phone. Clearing the browser's site data will remove that device's saved habits.

## Project structure

```text
Habbit-trecker/
├── docs/
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   ├── manifest.json
│   └── sw.js
└── README.md
```

## Publish with GitHub Pages

This public repository can use GitHub Pages on GitHub Free. In the repository, open **Settings → Pages**, choose **Deploy from a branch**, select `main` and `/docs`, then save. The site URL will be `https://xanon4ik.github.io/Habbit-trecker/` once GitHub finishes publishing it.
