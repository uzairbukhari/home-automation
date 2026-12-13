import { shiftDate } from './measurements';
export const iescoTariff={effectiveAt:'2026-02-12',source:'https://iesco.com.pk/tariff-guide',notification:'SRO 279(I)/2026',slabs:[{max:100,rate:22.44,allIn:40,fixedPerKw:200},{max:200,rate:28.91,allIn:46,fixedPerKw:300},{max:300,rate:33.10,allIn:51,fixedPerKw:350},{max:400,rate:36.46,allIn:55,fixedPerKw:400},{max:500,rate:38.95,allIn:58,fixedPerKw:500},{max:600,rate:40.22,allIn:61,fixedPerKw:675},{max:700,rate:41.85,allIn:63,fixedPerKw:675},{max:Infinity,rate:47.20,allIn:67,fixedPerKw:675}]};
/** The owner's tariff table (2026-12-05): per-unit cost after surcharges and taxes. Each slab gives a range; estimates use the highest value of it. The slab is chosen by the cycle's total units and prices every unit. */
export function estimatedRate(units:number){return iescoTariff.slabs.find(slab=>units<=slab.max)?.allIn??67;}
/** Monthly fixed charge for a sanctioned load in kW, from the same table (null when the load is not known). */
export function fixedCharge(units:number,sanctionedKw:number|null){return sanctionedKw===null?0:(iescoTariff.slabs.find(slab=>units<=slab.max)?.fixedPerKw??675)*sanctionedKw;}
/** The owner's real protected-consumer bill (read from the Oct and Nov 2026 IESCO bills, 2026-12-07): sanctioned load 2 kW, fixed Rs 200/kW, net unit rate after subsidy (about 11.5 up to 100 units, about 13.5 for 101-200, from Sep), about 19% tax on the net charge, and an FPA of about Rs 2.37/unit that IESCO bills a month later (approximated here on this cycle's units). */
/** The owner's real IESCO bills (Bill History on the Oct and Nov 2026 bills, read 2026-12-13), keyed by the first day of the 28th-to-27th cycle each covers. units = billed units, payable = grand total including the previous month's FPA. */
export const iescoBills:Record<string,{month:string;units:number;payable:number}>={
 '2026-02-28':{month:'Mar 26',units:0,payable:472},
 '2026-03-28':{month:'Apr 26',units:0,payable:472},
 '2026-04-28':{month:'May 26',units:0,payable:472},
 '2026-05-28':{month:'Jun 26',units:36,payable:870},
 '2026-06-28':{month:'Jul 26',units:27,payable:762},
 '2026-07-28':{month:'Aug 26',units:7,payable:579},
 '2026-08-28':{month:'Sep 26',units:102,payable:2133},
 '2026-09-28':{month:'Oct 26',units:52,payable:1197},
 '2026-10-28':{month:'Nov 26',units:24,payable:1091},
};
export const protectedTariff={sanctionedKw:2,fixedPerKw:200,slabs:[{max:100,rate:11.5},{max:200,rate:13.5},{max:Infinity,rate:20}],taxRate:.19,fpaPerKwh:2.37};
export function protectedBill(units:number){const u=Math.max(0,units),slab=protectedTariff.slabs.find(s=>u<=s.max)!,net=protectedTariff.fixedPerKw*protectedTariff.sanctionedKw+u*slab.rate;return net*(1+protectedTariff.taxRate)+u*protectedTariff.fpaPerKwh;}
/** Bill without solar, as an unprotected domestic consumer: the cycle's total units fall in an unprotected slab whose energy rate and fixed charge (per kW of sanctioned load) apply to every unit, plus the same tax and FPA as the real bill. */
export function unprotectedBill(units:number){const u=Math.max(0,units),slab=iescoTariff.slabs.find(s=>u<=s.max)!,net=slab.fixedPerKw*protectedTariff.sanctionedKw+u*slab.rate;return net*(1+protectedTariff.taxRate)+u*protectedTariff.fpaPerKwh;}
export const taxSources={gst:'https://download1.fbr.gov.pk/Docs/20267171373418951SalesTaxAct1990updatedupto30.06.2026.pdf',income:'https://download1.fbr.gov.pk/Docs/2026724177725705IncomeTaxOrdinanace2001.pdf',duty:'https://www.power.gov.pk/Detail/YThmNWQ5OGQtZGY5NC00NDk0LTgzN2MtZThhZTEzMTY5NTg2',fc:'https://iesco.com.pk/bill-calculator'};
export type TaxStatus='unknown'|'filer'|'non-filer';
export type PeriodAdjustment={fpaPerKwh:number|null;qtaPerKwh:number|null;fcPerKwh:number|null};
export type TariffSettings={taxStatus:TaxStatus;dutyPercent:number|null;periodAdjustments:Record<string,PeriodAdjustment>};
export const defaultTariffSettings:TariffSettings={taxStatus:'unknown',dutyPercent:null,periodAdjustments:{}};
export function parseTariffSettings(value:unknown):TariffSettings{
 let input=value;if(typeof input==='string'){try{input=JSON.parse(input)}catch{input={}}}
 const record=(input??{}) as Partial<TariffSettings>;
 return{taxStatus:record.taxStatus??'unknown',dutyPercent:record.dutyPercent??null,periodAdjustments:record.periodAdjustments??{}};
}
export function unprotectedRate(units:number){return iescoTariff.slabs.find(slab=>units<=slab.max)?.rate??47.20;}
export function billingCycle(date:string,billingDay:number){const day=Math.min(28,Math.max(1,Math.floor(billingDay))),yearMonth=date.slice(0,7),start=`${yearMonth}-${String(day).padStart(2,'0')}`;return date>=start?start:`${shiftDate(`${yearMonth}-01`,-1).slice(0,7)}-${String(day).padStart(2,'0')}`;}
type Cost={energy:number;duty:number;surcharge:number;adjustments:number;gst:number;income:number;total:number;rate:number};
export function variableCost(units:number,_settings:TariffSettings,_adjustment:PeriodAdjustment,_fixedForThreshold=0):Cost{
 // The owner's table already includes surcharges and taxes, so the bill is units times the highest all-in rate for the slab.
 void _settings;void _adjustment;void _fixedForThreshold;
 const rate=estimatedRate(Math.max(0,units)),energy=Math.max(0,units)*rate;
 return{energy,duty:0,surcharge:0,adjustments:0,gst:0,income:0,total:energy,rate};
}
export type Savings={total:number|null;energy:number|null;gst:number|null;duty:number|null;income:number|null;surcharge:number|null;adjustments:number|null;provisional:boolean;assumptions:string[];cycles:Array<{start:string;gridKwh:number;directSolarKwh:number;total:number;rateWithoutSolar:number}>;tariff:typeof iescoTariff};
export function directSolarSavings(days:Array<{date:string;gridKwh:number|null;directSolarKwh:number|null;partial:boolean}>,settings:TariffSettings,billingDay=1,fixedForThreshold=0):Savings{
 const groups=new Map<string,typeof days>();for(const day of days){const start=billingCycle(day.date,billingDay);groups.set(start,[...(groups.get(start)??[]),day]);}
 const assumptions=new Set<string>(),totals={total:0,energy:0,gst:0,duty:0,income:0,surcharge:0,adjustments:0},cycles:Savings['cycles']=[];
 for(const [start,group] of groups){
  if(start<iescoTariff.effectiveAt){assumptions.add('Cycles starting before 12 February 2026 need a historical tariff; excluded from this estimate.');continue;}
  const valid=group.filter(day=>day.gridKwh!==null&&day.directSolarKwh!==null);if(!valid.length)continue;
  if(group.some(day=>day.partial)||valid.length!==group.length)assumptions.add('Energy coverage is incomplete; totals and slab selection are provisional.');
  if(group[0].date!==start)assumptions.add('The full billing cycle is not recorded; slab selection is provisional.');
  const adjustment=settings.periodAdjustments[start]??{fpaPerKwh:null,qtaPerKwh:null,fcPerKwh:.43};
  const grid=valid.reduce((n,d)=>n+d.gridKwh!,0),direct=valid.reduce((n,d)=>n+d.directSolarKwh!,0),withSolar=variableCost(grid,settings,adjustment,fixedForThreshold),withoutSolar=variableCost(grid+direct,settings,adjustment,fixedForThreshold);
  for(const key of Object.keys(totals) as (keyof typeof totals)[])totals[key]+=withoutSolar[key]-withSolar[key];
  cycles.push({start,gridKwh:grid,directSolarKwh:direct,total:withoutSolar.total-withSolar.total,rateWithoutSolar:withoutSolar.rate});
 }
 return{...Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,cycles.length?v:null])) as typeof totals,provisional:assumptions.size>0,assumptions:[...assumptions],cycles,tariff:iescoTariff};
}
