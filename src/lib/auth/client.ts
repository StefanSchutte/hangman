"use client";

import { createAuthClient } from "better-auth/react";

/** Browser client for /api/auth/* (same origin, so no base URL needed). */
export const authClient = createAuthClient();
