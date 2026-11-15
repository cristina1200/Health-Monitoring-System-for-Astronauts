# Publishing the console on Render

The project runs as one web service on Render: the API and the built interface share one address. The file
`render.yaml` in the root of the repository describes it, so Render can create the service automatically.

## Before you start

- A GitHub account and a free Render account (https://render.com).
- The repository root must be the `orbital-health-console` folder, the one that contains `render.yaml`.

## 1. Put the project on GitHub

Create an empty repository named `orbital-health-console` on GitHub (without a README). Then, in the project
folder, run:

```
git init
git add .
git commit -m "Orbital Health Console"
git branch -M main
git remote add origin https://github.com/YOUR-USER/orbital-health-console.git
git push -u origin main
```

`.gitignore` keeps `node_modules`, the built files, the data the server writes, and `.env` files out of the
repository.

## 2. Create the service on Render

1. In the Render dashboard, choose **New** → **Blueprint**.
2. Connect your GitHub account and choose the `orbital-health-console` repository.
3. Apply the Blueprint. Render creates the web service `orbital-health-console` from `render.yaml`.
4. Wait for the build to finish (several minutes). The address is shown on the service page, for example
   `https://orbital-health-console.onrender.com`.

Without a Blueprint, choose **New** → **Web Service** and enter: runtime Node, build command
`npm install --include=dev && npm run build`, start command `npm start`, health check path `/api/health`,
and the environment variable `NODE_VERSION` set to `22`.

## 3. Check it

- Open the address. After a pause, the first load can take up to a minute on the free plan.
- `https://YOUR-ADDRESS/api/health` should show `{"ok":true}`.
- **Connect watch** works on this https address in Chrome or Edge (Web Bluetooth needs https or localhost).

## Things to know on the free plan

- The journal and the watch readings are not kept when the service restarts or is redeployed. The demo
  scenario is created again at start.
- The console has **no login**. Anyone with the address can press the demo buttons (reset, emergency, alerts)
  and send readings for Astronaut Gen. Do not connect a personal watch to a public address unless you intend
  to show its data.
- The AI assistant needs Ollama, which does not run on Render. The assistant then uses the local engine,
  which reads the same data and is deterministic.

## Updates

Pushing a new commit to `main` makes Render build and deploy the new version.
