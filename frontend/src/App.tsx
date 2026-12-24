import { Link, NavLink, Route, Routes } from "react-router-dom";

import { AnalysisPage } from "./pages/AnalysisPage";
import { DetailPage } from "./pages/DetailPage";
import { EditPage } from "./pages/EditPage";
import { HistoryPage } from "./pages/HistoryPage";
import { HomePage } from "./pages/HomePage";
import { StatsPage } from "./pages/StatsPage";
import { TagNetworkPage } from "./pages/TagNetworkPage";

const NAV_ITEMS = [
  { to: "/", label: "Home", end: true },
  { to: "/tag-network", label: "Tag Network", end: false },
  { to: "/analysis", label: "Analysis", end: false },
  { to: "/stats", label: "Stats", end: false },
  { to: "/history", label: "History", end: false },
];

export default function App() {
  return (
    <div className="min-h-screen bg-bg">
      <header className="bg-panel">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <Link to="/" className="flex items-baseline gap-2">
            <span className="text-base font-semibold tracking-tight text-text">PivotBox</span>
            <span className="text-xs text-subtle">quick IOC sharing</span>
          </Link>
          <nav className="flex items-center gap-1 text-sm">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded px-2.5 py-1.5 transition-colors ${
                    isActive ? "bg-accent/15 text-accent" : "text-muted hover:bg-panelSoft hover:text-text"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/tag-network" element={<TagNetworkPage />} />
          <Route path="/analysis" element={<AnalysisPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/indicators/:id" element={<DetailPage />} />
          <Route path="/indicators/:id/edit" element={<EditPage />} />
        </Routes>
      </main>
    </div>
  );
}
