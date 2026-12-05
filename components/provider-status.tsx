'use client';
import {OfflineLink as Link} from './app-shell';
import {useEffect,useState} from 'react';
import {readJson} from '@/lib/client-data';
import {freshnessLabel} from '@/lib/freshness';
import type {ProviderStatus} from '@/lib/providers/types';
import {useOffline} from './mobile-support';
export function ProviderStatusList(){
 const offline=useOffline(),[providers,setProviders]=useState<ProviderStatus[]|null>(null),[error,setError]=useState('');
 useEffect(()=>{let active=true;readJson<{providers:ProviderStatus[]}>('/api/connection-status').then(data=>{if(active)setProviders(data.providers);}).catch(reason=>{if(active)setError(reason instanceof Error?reason.message:'Provider status unavailable');});return()=>{active=false;};},[]);
 return <section className="setting-section"><h3>Are my accounts working?</h3><p className="source-note">Photon checks your inverter and smart devices every five minutes.</p>{!providers&&<p role="status">{error||(offline?'Go online to check.':'Checking…')}</p>}{providers?.map(provider=><div className="provider-status-row" key={provider.provider}><div><strong>{provider.provider==='tuya'?'Smart devices (Smart Life / Tuya)':'Solar inverter (DessMonitor)'}</strong><p>{provider.status==='connected'?'Working':provider.status==='degraded'?'Needs attention':'Nothing received yet'}{offline?' · saved status':''}</p><small>{provider.lastSuccessAt?freshnessLabel(provider.lastSuccessAt):'No successful update yet'}</small>{provider.blocker&&<p className="report-error">{provider.blocker}</p>}</div><span className="status-dot" data-status={provider.status} aria-hidden="true"/></div>)}<Link href="/settings?category=storage">See how data collection is going</Link></section>;
}
