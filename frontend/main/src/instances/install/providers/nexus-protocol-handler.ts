/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * OS registration for nxm:// is opt-in: callers may enable it only after the user confirms in-app.
 */

import { app } from "electron";
import path from "path";

import { isDev } from "../../../core/constants.js";
import { setNexusProtocolHandlerEnabled } from "./nexus-protocol-state.js";

export const configureNexusProtocolHandler = (shouldEnable: boolean): boolean => {
  if (!app.isReady()) throw new Error("The Nexus protocol handler can only be configured after app readiness");
  let result: boolean;
  if (shouldEnable) {
    result =
      isDev && process.argv[1]
        ? app.setAsDefaultProtocolClient("nxm", process.execPath, [path.resolve(process.argv[1])])
        : app.setAsDefaultProtocolClient("nxm");
  } else {
    result = app.removeAsDefaultProtocolClient("nxm");
  }
  setNexusProtocolHandlerEnabled(shouldEnable && result);
  return result;
};
