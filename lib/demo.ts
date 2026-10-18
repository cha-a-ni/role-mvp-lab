import {Match,Player,roles} from './evaluation';
const champs=['Ornn','LeeSin','Ahri','Jinx','Lulu','Camille','Viego','Syndra','Ezreal','Nautilus'];
const names=['고요한 탑','동선 설계자','달빛 여우','마지막 한 발','함께 걷는 길','사이드의 왕','안개 속 사냥꾼','구체의 궤적','비전 이동','깊은 바다'];
function rng(seed:number){return ()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};}
export function makeDemo(seed:number,id:string):Match{
 const r=rng(seed), duration=1800+Math.floor(r()*480);
 const participants:Player[]=Array.from({length:10},(_,i)=>{const support=i%5===4;return {participantId:i+1,teamId:i<5?100:200,teamPosition:roles[i%5],championName:champs[i],riotIdGameName:names[i],riotIdTagline:'DEMO',kills:Math.floor(r()*12),deaths:Math.floor(r()*9),assists:Math.floor(r()*18)+3,goldEarned:Math.round((support?7500:11000)+r()*6500),totalDamageDealtToChampions:Math.round((support?4000:15000)+r()*24000),totalDamageTaken:Math.round(12000+r()*30000),damageSelfMitigated:Math.round(10000+r()*40000),timeCCingOthers:Math.round(15+r()*80),totalHealsOnTeammates:support?Math.round(r()*10000):0,totalDamageShieldedOnTeammates:support?Math.round(r()*16000):0,totalTimeSpentDead:Math.round(r()*200),visionScore:Math.round((support?45:12)+r()*35),wardsPlaced:Math.round(8+r()*25),wardsKilled:Math.round(r()*12),totalMinionsKilled:support?25:Math.round(140+r()*160),neutralMinionsKilled:i%5===1?Math.round(100+r()*100):Math.round(r()*20),damageDealtToObjectives:Math.round(3000+r()*30000),damageDealtToTurrets:Math.round(r()*7000),champLevel:support?15:18,win:i<5};});
 return {metadata:{matchId:id},info:{gameDuration:duration,gameVersion:'16.20.1',queueId:420,participants}};
}
export const demoMatches=[makeDemo(42,'DEMO_001'),makeDemo(81,'DEMO_002'),makeDemo(132,'DEMO_003')];
export const demoReference=Array.from({length:80},(_,i)=>makeDemo(i+200,'SYNTHETIC_'+i));
