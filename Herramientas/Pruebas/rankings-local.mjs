// Interactive local-only preview. Nothing connects to Supabase or applies remote SQL.
import {database,localServer} from './rankings-local-lib.mjs';
const db=await database(),server=await localServer(db);
console.log('PRUEBA LOCAL AISLADA: '+server.base+'/games/football-games-ranking/');
console.log('PostgreSQL en memoria. Los votos de prueba desaparecen al cerrar este proceso.');
process.on('SIGINT',async()=>{await server.close();await db.close();process.exit();});
