/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Budget de rendu 3D selon la machine (fonctions pures, testées).
 */

/** Part du budget de particules selon le nombre de cœurs (machines modestes : moins d'effets). */
export const particleFactor = (cores: number = navigator.hardwareConcurrency || 4): number =>
  cores <= 4 ? 0.35 : cores <= 8 ? 0.7 : 1;

/** Nombre de particules à dessiner pour un budget de référence. */
export const particleCount = (base: number, cores?: number): number => Math.max(1, Math.round(base * particleFactor(cores)));
