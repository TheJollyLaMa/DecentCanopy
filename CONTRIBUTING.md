# Contributing to DecentCanopy

Thank you for your interest in contributing to DecentCanopy! This guide will walk you through the process of setting up the project locally and making your first contribution.

## Prerequisites

To contribute to this project, you will need:
- [Node.js](https://nodejs.org/) (v22 or later recommended)
- [npm](https://www.npmjs.com/)

## Local Setup

1. **Clone the repository:**
   ```bash
   git clone https://github.com/TheJollyLaMa/DecentCanopy.git
   cd DecentCanopy
   ```

2. **Install dependencies:**
   The project's dependencies are primarily located in the `relay/` directory, which handles backend and proxy functionality.
   ```bash
   cd relay
   npm install
   cd ..
   ```

## Running Locally

### Web Application
DecentCanopy is a static web application. You can serve the root directory using any static web server. For example, using `npx`:
```bash
npx serve .
```
Then open your browser to the address provided (usually `http://localhost:3000`).

### Relay Server
To run the relay server locally (required for some features like GitHub integration):
```bash
cd relay
node server.js
```

### Running Scripts
Many utility scripts are located in the `scripts/` directory. To run them, you may need to point Node.js to the dependencies installed in the `relay/` directory:
```bash
NODE_PATH=./relay/node_modules node scripts/some-script.js
```

## Running Tests

We use a custom test runner that identifies tests affected by your changes.

- **Run all tests:**
  ```bash
  node test/run-affected.mjs --full
  ```
- **Run only affected tests:**
  ```bash
  node test/run-affected.mjs
  ```

## Data Model Organization

DecentCanopy uses a decentralized data model stored as JSON files in the `data/` directory.

- **Projects (`data/projects.json`):** The primary list of projects in the canopy.
- **Associations (`data/associations.json`):** Defines how projects and entities are connected.
- **Creators (`data/decent-creators.json`):** Metadata about the creators involved in the projects.
- **Activity (`data/repository-activity.json`):** Aggregated activity data from the network.
- **Agency Data (`data/agency-map.json`, `data/agency-pins.json`):** Information related to the Agency's role in the ecosystem, including project mappings and IPFS pinning manifests.

The "Canopy" represents the overall graph of connected work, while "Associations" are the edges between nodes in this graph.

## Contribution Flow

1. **Open an Issue:** Before starting work, please search for an existing issue or open a new one on our [Issue Tracker](https://github.com/TheJollyLaMa/DecentCanopy/issues) to discuss your proposed changes. This ensures your effort is aligned with the project's goals.
2. **Create a Branch:** Work on a descriptive branch name (e.g., `fix/bug-description` or `feat/new-feature`).
3. **Small, Focused PRs:** We prefer small PRs that do one thing well. This makes reviews more effective and faster.
4. **Reference Issues:** Use GitHub's linking keywords in your PR description (e.g., `Closes #123`) to automatically link and close the issue upon merge.
5. **Review Process:** A maintainer will review your PR. They will check for:
   - Code quality and consistency with the existing codebase.
   - Passing tests (both automated and manual).
   - Proper data model updates and JSON integrity.
   - Documentation clarity.

## Good First Contributions

New to the project? Here are some great ways to get started:
- **Documentation:** Improve the READMEs, add comments to complex scripts, or clarify this guide.
- **Tests:** Add unit tests for existing scripts in the `scripts/` directory or improve test coverage in the `test/` directory.
- **UI Fixes:** Help improve the frontend in `index.html` or the `dreach/web/` directory.
- **Bug Reports:** If you find a bug, report it with clear reproduction steps.

## Reporting Bugs

When reporting a bug, please provide:
1. A clear and descriptive title.
2. Specific steps to reproduce the issue.
3. What you expected to happen vs. what actually happened.
4. Any relevant screenshots, error logs, or browser console output.

## Payouts and Bounties

DecentCanopy uses an automated payroll system for contributors. Payouts are typically made in **USDC on the Base network**.
- To be eligible, ensure you have submitted a [Contributor Request](https://github.com/TheJollyLaMa/DecentCanopy/issues/new?template=contributor-request.yml) with your wallet address.
- Bounties are queued automatically when a PR is merged or a testing task is approved.
- You can track the payroll queue in `payroll-queue.json`.

---
*By contributing, you agree that your contributions will be licensed under the project's existing licenses (CC-BY-4.0).*