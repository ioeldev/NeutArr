import { createBrowserRouter } from "react-router";
import { OverviewPage } from "../features/overview/overview.page";
import { AppLayout } from "./app-layout";

export const router = createBrowserRouter(
  [{ path: "/", element: <AppLayout />, children: [{ index: true, element: <OverviewPage /> }] }],
  { basename: "/ui" },
);
