/* smol brains: pace.js (built from src/pace.js by tools/strip.js: edit that file, not this one) */
(function(){
"use strict";
var SB=window.SB=window.SB||{};
var X=SB.Ext;
if(!X)return;
var P=SB.Pace={};
function q(g,k){return(g&&g.quests&&g.quests[k])||{};}
function keys(o){return o?Object.keys(o).length:0;}
function n(g,k){var s=g.quests&&g.quests.pace;return(s&&s.n&&s.n[k])||0;}
P.STAGES=[
{id:"core",tabs:["words","book","grow","wear"]},
{id:"harvest",tabs:["harvest"],icon:"🌾",say:"the tide brings fish, and the hill has good dirt: 🌾 harvest is in the bag.",
t:"catch a fish, pick a crop or open a chest",done:function(g){var h=q(g,"harvest");return keys(h.fish)+keys(h.crops)+keys(h.dishes)+n(g,"chestOpened")>0;}},
{id:"friends",tabs:["friends","life","animals"],icon:"💗",say:"nobody has to be alone out here: 💗 friends, 🧬 life and 🐾 animals are in the bag.",
t:"give a smol a gift, or tame a critter",done:function(g){return n(g,"gift")+n(g,"tamed")>0;}},
{id:"fight",tabs:["fight","deep"],icon:"🏏",say:"the grumps have found the camp: 🏏 fight and the 🕳 deep are in the bag.",
t:"land a power swing, set a trap, or dig in a delve",done:function(g){return n(g,"powerHit")+n(g,"trapSet")+n(g,"shot")+n(g,"deepDig")>0;}},
{id:"town",tabs:["town","land","helpers3","motion3"],icon:"🏘",say:"time for real homes: 🏘 town, 🌱 land, 🏺 helpers and 🪜 moves are in the bag.",
t:"furnish a home or make it bigger",done:function(g){return n(g,"homeUpgraded")+n(g,"townFurniture")+n(g,"townCosy")>0;}},
{id:"dark",tabs:["dark","lantern"],icon:"🕯",say:"the wreck creaks at night. 📜 notices and 🕯 the Lantern's powers are in the bag.",
t:"learn a Lantern power",done:function(g){return keys(q(g,"powers").tree)>0;}}
];
P.TAB_STAGE={};
P.STAGES.forEach(function(s,i){s.tabs.forEach(function(id){P.TAB_STAGE[id]=i;});});
P.EARLY={chestOpened:1,gift:2,tamed:2,powerHit:3,trapSet:3,shot:3,deepDig:3,homeUpgraded:4,townFurniture:4,townCosy:4,bossBeaten:5};
P.PAY=3;
P.FRESH_T=120;
P.state=function(g){
if(!g)return null;
var Q=g.quests||(g.quests={ch:0,done:{},n:{}});
if(!Q.pace){
var fresh=(g.time||0)<SB.DAY_LENGTH*0.335+P.FRESH_T&&!(Q.ch>0)&&!g.showcase&&!g.sandbox;
Q.pace={on:fresh,stage:0,tried:{},n:{}};
}
var s=Q.pace;s.tried=s.tried||{};s.n=s.n||{};s.early=s.early||{};
return s;
};
P.on=function(g){var s=P.state(g);return!!(s&&s.on);};
P.due=function(g){
var day=(g.world&&g.world.dayIndex!=null?g.world.dayIndex:Math.floor((g.time||0)/SB.DAY_LENGTH));
var ch=(g.quests&&g.quests.ch)||0;
return Math.min(P.STAGES.length-1,Math.max(day,ch));
};
P.open=function(g,id){
if(!P.on(g))return true;
var st=P.TAB_STAGE[id];
if(st==null)return true;
var s=g.quests.pace;
return st<=s.stage||!!s.early[st];
};
P.stage=function(g){var s=P.state(g);return s&&s.on?s.stage:P.STAGES.length-1;};
P.TIER_CAP=[4,5];
P.tierCap=function(g){
if(!g||!P.on(g))return 99;
var b=SB.Bosses&&SB.Bosses.beaten?SB.Bosses.beaten(g):2;
return b<P.TIER_CAP.length?P.TIER_CAP[b]:99;
};
P.openAll=function(g){var s=P.state(g);if(s){s.on=false;s.stage=P.STAGES.length-1;}};
var shown=X.shownTabs;
X.shownTabs=function(game,c){
var all=shown(game,c);
if(!game||!P.on(game))return all;
return all.filter(function(t){return P.open(game,t.id);});
};
function say(g,text){
try{if(SB.UI&&SB.UI.toast&&!g.headless)SB.UI.toast(text,"good",6000);}catch(e){}
try{if(SB.PovHud&&SB.PovHud.say&&SB.Possess&&SB.Possess.active)SB.PovHud.say(text);}catch(e){}
if(SB.Game&&SB.Game.note)SB.Game.note(g,text);
}
function opened(g,i,early){
var st=P.STAGES[i];
if(!st||!st.say)return;
SB.bus.emit("paceOpen",{stage:i,id:st.id,early:!!early});
say(g,early?"you found it yourself. "+st.say:st.say);
}
var acc=0;
X.on("tick",function(game,dt){
if(!game||game.showcase)return;
acc-=dt;
if(acc>0)return;
acc=1;
var s=P.state(game);
if(!s.on)return;
var due=P.due(game);
while(s.stage<due){s.stage++;if(!s.early[s.stage])opened(game,s.stage,false);}
for(var i=1;i<P.STAGES.length;i++){
var st=P.STAGES[i];
if(s.tried[st.id]||!(i<=s.stage||s.early[i]))continue;
var ok=false;try{ok=!!st.done(game);}catch(e){}
if(ok){s.tried[st.id]=Math.round(game.time);SB.Game.addSparks(game,P.PAY,null);SB.bus.emit("paceTried",{stage:i,id:st.id});}
}
});
X.on("goals",function(game,add){
if(!P.on(game))return;
var s=game.quests.pace;
for(var i=P.STAGES.length-1;i>=1;i--){
var st=P.STAGES[i];
if(!(i<=s.stage||s.early[i])||s.tried[st.id])continue;
add(st.icon+" try it: "+st.t,"+"+P.PAY+" ✨",false,false);
return;
}
});
Object.keys(P.EARLY).forEach(function(ev){
SB.bus.on(ev,function(){
var g=SB.Game&&SB.Game.current;
if(!g||g.showcase)return;
var s=P.state(g);
s.n[ev]=(s.n[ev]||0)+1;
if(!s.on)return;
var i=P.EARLY[ev];
if(i>s.stage&&!s.early[i]){s.early[i]=Math.round(g.time);opened(g,i,true);}
});
});
})();
