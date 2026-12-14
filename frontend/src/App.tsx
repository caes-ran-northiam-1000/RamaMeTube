import AppRoutes from "./routes";
import { AppErrorBoundary } from "./components/common/AppErrorBoundary";

export default function App() {
  return (
    <AppErrorBoundary>
      <AppRoutes />
    </AppErrorBoundary>
  );
}
