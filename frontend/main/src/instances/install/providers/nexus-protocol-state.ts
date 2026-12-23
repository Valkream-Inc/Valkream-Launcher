/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Process-local state for the explicitly enabled NXM protocol handler.
 */

let enabled = false;

export const setNexusProtocolHandlerEnabled = (value: boolean): void => {
  enabled = value;
};

export const isNexusProtocolHandlerEnabled = (): boolean => enabled;
