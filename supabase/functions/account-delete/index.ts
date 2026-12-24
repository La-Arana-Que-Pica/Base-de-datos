import { createHandler } from './handler.mjs';
import { settings } from '../_shared/servidor.mjs';
Deno.serve(createHandler(settings(Deno.env)));
