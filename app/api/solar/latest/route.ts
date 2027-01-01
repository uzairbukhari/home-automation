import { freshness } from '@/lib/freshness';
import { getOwnerUser } from '@/lib/owner-auth';
import { cachedSnapshot, collectionHealth } from '@/lib/solar-store';
import { solarToday } from '@/lib/solar-today';

export async function GET(request?:Request){if(!await getOwnerUser())return Response.json({error:'Unauthorized'},{status:401});try{const summary=request?new URL(request.url).searchParams.get('summary')==='1':false,snapshot=await cachedSnapshot(true,!summary);if(!snapshot)return Response.json({error:'No saved solar readings yet. Run a provider refresh or configure collection.'},{status:503});const stale=freshness(snapshot.updatedAt).stale;const today=summary?await solarToday(snapshot.device.serial,snapshot.updatedAt).catch(()=>null):undefined;return Response.json({...snapshot,today,stale,refreshing:false,readings:snapshot.readings.map(r=>({...r,quality:r.value===null?'missing':stale?'stale':r.quality})),collection:await collectionHealth()},{headers:{'cache-control':'private, no-store'}});}catch(error){return Response.json({error:String(error)},{status:503});}}
