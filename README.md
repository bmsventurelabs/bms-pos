# BMS POS (Business Management System Point of Sale) 🚀

A premium, state-of-the-art Business Management System Point of Sale monorepo featuring a high-fidelity React Native Expo mobile client and a real-time Convex server backend. Built with a focus on rich aesthetics, custom UI systems, and zero-compromise performance.

---

## 🏗️ Architecture & Monorepo Structure

This project is orchestrated using **Turborepo** and **pnpm** as a highly efficient monorepo:

```
├── apps/
│   └── mobile/           # Expo React Native mobile application
├── convex/               # Convex cloud backend (functions, schema, and queries)
├── package.json          # Root configuration and workspace scripts
└── pnpm-workspace.yaml   # Monorepo workspace settings
```

---

## ✨ Features & Core Tech Stack

- 📱 **Mobile Client**: Expo SDK with React Native, utilizing file-based routing via `expo-router` and a premium, dark-mode-first custom styling system.
- ⚡ **Backend Engine**: Convex Server providing instantaneous reactive synchronization, ultra-fast queries/mutations, and built-in secure authorization.
- 🔑 **Secure Authentication**: Modular, multi-step Phone & OTP Authentication powered by Convex Auth and integrated with **BulkSMS** for cellular OTP dispatch.
- 🛡️ **Premium UI System**: Reusable, atomic design components defined in `apps/mobile/src/components/ui/`:
  - `View`: Flexible container supporting standard layout shortcuts, including flex, rows, centering, padding, margins, shadows, and **absolute/relative positioning helpers**.
  - `Avatar`: Dynamic profile avatar that scales image size, borders, and text font-sizes proportionally to passed style/containerStyle overrides.
  - `Button`, `Card`, `Text`, `Toast`, `Spinner`, `Toggle`, `OtpInput`.

---

## 🚀 Getting Started

### Prerequisites

- [pnpm](https://pnpm.io/) (v9.x or higher recommended)
- [Node.js](https://nodejs.org/) (v18.x or higher)
- [Expo Go] app on your mobile device (for local development) or an Android/iOS emulator.

### 1. Installation

Clone this repository and install all workspace dependencies:

```bash
pnpm install
```

### 2. Environment Configuration

Ensure your local environment variables are set up. Create a `.env.local` file at the project root with the following fields:

```env
CONVEX_DEPLOYMENT=your-convex-deployment-url
EXPO_PUBLIC_CONVEX_URL=your-convex-url
BULKSMS_USERNAME=your-bulksms-username
BULKSMS_PASSWORD=your-bulksms-password
JWT_SECRET=your-secure-jwt-secret
SITE_URL=your-auth-site-url
```

### 3. Development Workflow

Run both the Convex backend compiler and the React Native dev server concurrently from the root directory:

```bash
pnpm dev
```

Alternatively, you can run individual scripts:

- **Start Convex Backend Sync**:
  ```bash
  npx convex dev
  ```
- **Start Expo Mobile Client**:
  ```bash
  pnpm dev:mobile
  ```
- **Clear Expo Cache & Start**:
  ```bash
  pnpm dev:mobile:clear
  ```

---

## 🎨 Custom UI System Highlights

### Flexible Container Positioning (`View`)
The custom `<View>` component supports `absolute` and `relative` layout flags directly as boolean props:

```tsx
import { View } from "@/components/ui/View";

// Easily create a parent container with relative alignment and absolute children:
<View relative style={{ width: 88, height: 88 }}>
  <Avatar name="Jane Doe" size="xl" />
  <View absolute bg="success" style={{ width: 18, height: 18, bottom: 2, right: 2 }} />
</View>
```

### Proportional Avatar Sizing & Fallbacks (`Avatar`)
Our `<Avatar>` supports dynamic style overrides. Passing custom dimensions automatically rescales the inner image/fallback initials and font sizes perfectly:

```tsx
import { Avatar } from "@/components/ui/Avatar";

// Dynamic styling override:
<Avatar 
  name="POS Cashier" 
  style={{ width: 88, height: 88 }} 
/>
```

---

## 🛠️ Monorepo Operations

- **Build all workspace targets**: `pnpm build`
- **Lint all workspaces**: `pnpm lint`
- **Clean builds and caches**: `pnpm clean`

---

## 📄 Author

**BMS Venture Labs (Pty) Ltd**
