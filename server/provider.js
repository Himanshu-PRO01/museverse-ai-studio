import { generateWithProvider as gen, getGenerationStatus as status } from "../functions/api/_provider.js";
export function generateWithProvider(input) { return gen(process.env, input); }
export function getGenerationStatus(id, mode) { return status(process.env, id, mode); }
