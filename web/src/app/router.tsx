import { createBrowserRouter } from "react-router";
import { AppLayout } from "./app-layout";

export const router = createBrowserRouter([{ path: "/", element: <AppLayout /> }]);
