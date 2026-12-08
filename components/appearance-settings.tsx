'use client';
import {useEffect,useState} from 'react';
export type Appearance='system'|'light'|'dark'|'candy'|'ocean';
export const appearanceScript=`(()=>{try{const p=localStorage.getItem('photon-appearance')||'system';const pal=p==='candy'||p==='ocean'?p:'';const d=p==='dark'||p==='ocean'||(p==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);const r=document.documentElement;r.classList.toggle('dark',d);r.dataset.theme=d?'dark':'light';if(pal)r.dataset.palette=pal;else delete r.dataset.palette;r.style.colorScheme=d?'dark':'light';}catch{}})()`;
const META:Record<string,string>={light:'#f7f7f2',dark:'#111a1e',candy:'#f3efff',ocean:'#04293a'};
function apply(value:Appearance) {
 const dark=value==='dark'||value==='ocean'||(value==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);
 const root=document.documentElement,palette=value==='candy'||value==='ocean'?value:'';
 root.classList.toggle('dark',dark);root.dataset.theme=dark?'dark':'light';
 if(palette)root.dataset.palette=palette;else delete root.dataset.palette;
 root.style.colorScheme=dark?'dark':'light';
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',META[palette||(dark?'dark':'light')]);
}
export function AppearanceListener(){useEffect(()=>{const media=matchMedia('(prefers-color-scheme: dark)'),sync=()=>apply((localStorage.getItem('photon-appearance') as Appearance)||'system');sync();media.addEventListener('change',sync);return()=>media.removeEventListener('change',sync);},[]);return null;}
const LABELS:Record<Appearance,string>={system:'System',light:'Light',dark:'Dark',candy:'Candy Pop',ocean:'Ocean Vivid'};
export function AppearanceSettings(){const [value,setValue]=useState<Appearance>('system');useEffect(()=>{queueMicrotask(()=>setValue((localStorage.getItem('photon-appearance') as Appearance)||'system'));},[]);return <section className="setting-section"><h2>Appearance</h2><p className="source-note">Choose a theme for this device. System follows your device’s appearance. Candy Pop is bright and light, Ocean Vivid is bold and dark.</p><div className="appearance-options" role="radiogroup" aria-label="Appearance">{(['system','light','dark','candy','ocean'] as const).map(mode=><button key={mode} role="radio" aria-checked={value===mode} onClick={()=>{localStorage.setItem('photon-appearance',mode);setValue(mode);apply(mode);}}><span className={`theme-preview ${mode}`}/>{LABELS[mode]}</button>)}</div></section>;}
