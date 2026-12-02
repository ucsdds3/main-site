import { useEffect } from "react";
import { Route, Routes, useLocation } from "react-router-dom";

import { useSiteHandler } from "src/Hooks/useSiteHandler";
import { useAuthStore } from "src/Sites/Members/Hooks/useAuthStore";
import Events from "src/Shared/Events/EventPage";

import Auth from "./Pages/Auth/Auth";
import Leaderboard from "./Pages/Events/Leaderboard";
import Home from "./Pages/Home/Home";
import Profile from "./Pages/Profile/Profile";
import Store from "./Pages/Store/Store";
import Admin from "./Pages/Admin/Admin";
import Fundraising from "./Pages/Admin/Fundraising";
import Insights from "./Pages/Admin/Insights";
import Sprints from "./Pages/Sprints/Sprints";
import Applications from "./Pages/Applications/Applications";
import type { AdminLevel } from "./Pages/Admin/Utils/types";

const isBoardOrExec = (level: AdminLevel | null) => level === "Board" || level === "Executive";

const Members = () => {
  const { authState, adminLevel } = useAuthStore();
  const { navigate } = useSiteHandler();
  const location = useLocation();

  useEffect(() => {
    if (authState != "authenticated") {
      if (location.pathname !== "/auth") {
        const nextURL = location.pathname + (location.search || "");
        navigate({ pathname: "/auth", nextURL });
      }
    } else if (adminLevel == null && location.pathname.includes("admin"))
      navigate({ pathname: "/" });
    else if (location.pathname.includes("sprints") && !isBoardOrExec(adminLevel))
      navigate({ pathname: "/" });
    else if (location.pathname.includes("/admin/fundraising") && !isBoardOrExec(adminLevel))
      navigate({ pathname: "/" });
    else if (location.pathname.includes("/admin/applications") && !isBoardOrExec(adminLevel))
      navigate({ pathname: "/" });
    console.log(authState, "MEMBERS");
  }, [authState, adminLevel, location.pathname, location.search]);

  return (
    <Routes>
      <Route index element={<Home />} />
      <Route path="/admin" element={<Admin />} />
      <Route path="/admin/insights" element={<Insights />} />
      <Route path="/admin/fundraising" element={<Fundraising />} />
      <Route path="/admin/applications" element={<Applications />} />
      <Route path="/admin/applications/:formId" element={<Applications />} />
      <Route path="/auth" element={<Auth />} />
      <Route path="/events/leaderboard" element={<Leaderboard />} />
      <Route path="/events" element={<Events />} />
      <Route path="/profile" element={<Profile />} />
      <Route path="/sprints" element={<Sprints />} />
      <Route path="/sprints/:sprintId" element={<Sprints />} />
      <Route path="/store" element={<Store />} />
    </Routes>
  );
};

export default Members;
