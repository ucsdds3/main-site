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
import CategoryGrid from "./Pages/Store/Pages/CategoryGrid";
import ItemDetail from "./Pages/Store/Pages/ItemDetail";
import OrderHistory from "./Pages/Store/Pages/OrderHistory";
import Cart from "./Pages/Store/Pages/Cart";
import Checkout from "./Pages/Store/Pages/Checkout";
import Confirmation from "./Pages/Store/Pages/Confirmation";
import OrdersBoard from "./Pages/Store/Admin/OrdersBoard";
import ProductsStock from "./Pages/Store/Admin/ProductsStock";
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
    else if (location.pathname.startsWith("/store/admin") && !isBoardOrExec(adminLevel))
      navigate({ pathname: "/store" });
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
      <Route path="/store/category/:category" element={<CategoryGrid />} />
      <Route path="/store/item/:slug" element={<ItemDetail />} />
      <Route path="/store/orders" element={<OrderHistory />} />
      <Route path="/store/cart" element={<Cart />} />
      <Route path="/store/checkout" element={<Checkout />} />
      <Route path="/store/confirmation" element={<Confirmation />} />
      <Route path="/store/admin" element={<OrdersBoard />} />
      <Route path="/store/admin/products" element={<ProductsStock />} />
    </Routes>
  );
};

export default Members;
