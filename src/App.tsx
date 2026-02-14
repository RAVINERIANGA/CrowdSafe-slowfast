import { useEffect, useState, useMemo, useRef } from "react";
import {
    Area,
    AreaChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
    CartesianGrid,
    Bar,
    BarChart,
    Cell
} from "recharts";
import { useGoogleLogin } from "@react-oauth/google";
import { motion, AnimatePresence } from "framer-motion";
import { Toaster, toast } from "sonner";
import { BrowserRouter, Routes, Route, useNavigate, useLocation } from "react-router-dom";

const TICK_MS = 2000;
const MAX_POINTS = 30;

type View = "dashboard" | "logistics" | "sectors" | "analytics" | "settings" | "heatmap";
type RiskLevel = "safe" | "warning" | "critical";
type ZoneType = "stage" | "gate" | "hospitality" | "access";

type ZoneConfig = {
    name: string;
    type: ZoneType;
    capacity: number;
    share: number;
    unsafePct: number;
};

type ZoneState = ZoneConfig & {
    occupancy: number;
    minutesToUnsafe: number;
    risk: RiskLevel;
    actions: string[];
};

type RatePoint = {
    t: string;
    rate: number;
};

type UserData = {
    name: string;
    email: string;
    picture: string;
};

const ZONES: ZoneConfig[] = [
    { name: "Main Stage", type: "stage", capacity: 3200, share: 0.7, unsafePct: 0.85 },
    { name: "Food Court", type: "hospitality", capacity: 1400, share: 0.2, unsafePct: 0.9 },
    { name: "VIP Lounge", type: "hospitality", capacity: 400, share: 0.1, unsafePct: 0.75 },
    { name: "North Gate", type: "gate", capacity: 800, share: 0.05, unsafePct: 0.8 },
    { name: "South Gate", type: "gate", capacity: 800, share: 0.05, unsafePct: 0.8 }
];

const getContextActions = (type: ZoneType, risk: RiskLevel): string[] => {
    if (risk === "safe") return ["Monitor", "Normal Ops"];
    const actions: Record<ZoneType, Record<Exclude<RiskLevel, "safe">, string[]>> = {
        stage: {
            warning: ["Check Barriers", "Deploy Front Stewards"],
            critical: ["Pause Event", "Emergency Lighting", "Open Pit Exits"]
        },
        gate: {
            warning: ["Open Queue B", "Deploy Guard Surge"],
            critical: ["Close Gate", "Redirect to South", "Halt Ticketing"]
        },
        hospitality: {
            warning: ["Clear Exit Ways", "Steward Alert"],
            critical: ["Evacuate Zone", "Deploy Fire Safety"]
        },
        access: {
            warning: ["Limit Flow"],
            critical: ["Hard Stop Flow", "Deploy Crowd Control"]
        }
    };
    return actions[type][risk as Exclude<RiskLevel, "safe">];
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const formatTime = (date: Date) => date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const computeRisk = (occPct: number, mins: number): RiskLevel => {
    if (occPct > 0.9 || mins < 5) return "critical";
    if (occPct >= 0.7 || mins <= 15) return "warning";
    return "safe";
};

// --- SUBSYSTEM: HEATMAP ---
function HeatmapView({ zones }: { zones: ZoneState[] }) {
    return (
        <div className="flex flex-col h-full space-y-8 bg-slate-900 p-8 rounded-3xl border border-slate-800 shadow-2xl overflow-hidden relative">
            <div className="absolute top-0 right-0 p-8 opacity-10 pointer-events-none">
                <div className="text-[120px] font-black italic">NYAYO</div>
            </div>

            <div className="flex justify-between items-center relative z-10">
                <div>
                    <h2 className="text-3xl font-black text-white italic uppercase tracking-tighter">Tactical Heatmap</h2>
                    <p className="text-slate-400 text-sm font-bold uppercase tracking-[0.2em] mt-1">Stadia Intelligence Node 01</p>
                </div>
                <div className="flex gap-4">
                    <div className="px-4 py-2 bg-slate-800 rounded-lg border border-slate-700 flex items-center gap-2">
                        <div className="h-2 w-2 bg-emerald-500 rounded-full animate-pulse" />
                        <span className="text-[10px] font-black text-white uppercase tracking-widest">Live Sensors</span>
                    </div>
                </div>
            </div>

            <div className="flex-1 relative flex items-center justify-center">
                <svg viewBox="0 0 800 500" className="w-full max-w-4xl drop-shadow-[0_0_50px_rgba(0,0,0,0.5)]">
                    {/* Stadium Perimeter */}
                    <ellipse cx="400" cy="250" rx="380" ry="240" fill="none" stroke="#334155" strokeWidth="4" strokeDasharray="10 5" />
                    <ellipse cx="400" cy="250" rx="350" ry="210" fill="#0f172a" stroke="#1e293b" strokeWidth="2" />

                    {/* Central Pitch (Inner) */}
                    <rect x="200" y="150" width="400" height="200" rx="100" fill="#1e293b" stroke="#334155" />

                    {/* Zones Definition */}
                    {/* Main Stage (Front Center) */}
                    <path
                        d="M 250,150 A 150,150 0 0 1 550,150 L 580,120 A 200,200 0 0 0 220,120 Z"
                        fill={zones.find(z => z.name === "Main Stage")?.risk === 'critical' ? '#dc2626' : zones.find(z => z.name === "Main Stage")?.risk === 'warning' ? '#f59e0b' : '#334155'}
                        className="transition-colors duration-500"
                    />
                    <text x="400" y="100" textAnchor="middle" fill="white" fontSize="10" fontWeight="900" className="uppercase tracking-widest opacity-50">Main Stage Area</text>

                    {/* Food Court (Left Flank) */}
                    <path
                        d="M 150,200 A 300,300 0 0 0 150,300 L 100,320 A 350,350 0 0 1 100,180 Z"
                        fill={zones.find(z => z.name === "Food Court")?.risk === 'critical' ? '#dc2626' : zones.find(z => z.name === "Food Court")?.risk === 'warning' ? '#f59e0b' : '#334155'}
                        className="transition-colors duration-500"
                    />

                    {/* VIP (Right Flank) */}
                    <path
                        d="M 650,200 A 300,300 0 0 1 650,300 L 700,320 A 350,350 0 0 0 700,180 Z"
                        fill={zones.find(z => z.name === "VIP Lounge")?.risk === 'critical' ? '#dc2626' : zones.find(z => z.name === "VIP Lounge")?.risk === 'warning' ? '#f59e0b' : '#334155'}
                        className="transition-colors duration-500"
                    />

                    {/* North Gate (Top Left) */}
                    <circle
                        cx="180" cy="80" r="15"
                        fill={zones.find(z => z.name === "North Gate")?.risk === 'critical' ? '#dc2626' : zones.find(z => z.name === "North Gate")?.risk === 'warning' ? '#f59e0b' : '#334155'}
                        className="transition-colors duration-500"
                    />
                    <text x="180" y="55" textAnchor="middle" fill="white" fontSize="8" fontWeight="900" className="uppercase">North Gate</text>

                    {/* South Gate (Bottom Right) */}
                    <circle
                        cx="620" cy="420" r="15"
                        fill={zones.find(z => z.name === "South Gate")?.risk === 'critical' ? '#dc2626' : zones.find(z => z.name === "South Gate")?.risk === 'warning' ? '#f59e0b' : '#334155'}
                        className="transition-colors duration-500"
                    />
                    <text x="620" y="450" textAnchor="middle" fill="white" fontSize="8" fontWeight="900" className="uppercase">South Gate</text>
                </svg>
            </div>

            <div className="grid grid-cols-5 gap-4 relative z-10">
                {zones.map(z => (
                    <div key={z.name} className={`p-4 rounded-xl border ${z.risk === 'critical' ? 'bg-red-500/20 border-red-500 shadow-lg shadow-red-500/20' : 'bg-slate-800/50 border-slate-700'}`}>
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{z.name}</p>
                        <div className="flex justify-between items-baseline">
                            <span className="text-xl font-black text-white italic tabular-nums">{Math.round((z.occupancy / z.capacity) * 100)}%</span>
                            <span className={`text-[8px] font-black uppercase ${z.risk === 'critical' ? 'text-red-500' : 'text-slate-500'}`}>{z.risk}</span>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

// --- MAIN APPLICATION WRAPPER ---
function MainApp() {
    const [user, setUser] = useState<UserData | null>(null);
    const [search, setSearch] = useState("");
    const [isHighFlowMode, setIsHighFlowMode] = useState(false);
    const notifiedZones = useRef<Set<string>>(new Set());

    const navigate = useNavigate();
    const location = useLocation();

    // Map URL path to internal active view
    const activeView = useMemo(() => {
        const path = location.pathname.replace("/", "");
        return (path || "dashboard") as View;
    }, [location.pathname]);

    const handleNavigate = (view: View) => {
        navigate(view === "dashboard" ? "/" : `/${view}`);
    };

    const [rateSeries, setRateSeries] = useState<RatePoint[]>(() => {
        const now = new Date();
        return Array.from({ length: 15 }, (_, i) => ({
            t: formatTime(new Date(now.getTime() - (15 - i) * TICK_MS)),
            rate: 100 + Math.random() * 20
        }));
    });

    const [zones, setZones] = useState<ZoneState[]>(() => ZONES.map(z => ({
        ...z, occupancy: Math.round(z.capacity * 0.45), minutesToUnsafe: 30, risk: "safe", actions: getContextActions(z.type, "safe")
    })));

    useEffect(() => {
        if (!user) return;
        const interval = setInterval(() => {
            setRateSeries(prev => {
                const lastRate = prev[prev.length - 1].rate;
                const delta = isHighFlowMode ? (Math.random() * 25 + 5) : (Math.random() - 0.5) * 12;
                const nextRate = clamp(lastRate + delta, 60, isHighFlowMode ? 350 : 250);
                const timeStr = formatTime(new Date());
                const updatedSeries = [...prev, { t: timeStr, rate: Math.round(nextRate) }].slice(-MAX_POINTS);

                setZones(zs => zs.map(z => {
                    const incoming = nextRate * z.share;
                    const flowFactor = isHighFlowMode ? 1.8 : 1.0;
                    const newOcc = clamp(z.occupancy + (incoming * (TICK_MS / 60000) * flowFactor), 0, z.capacity);
                    const mins = (z.capacity * z.unsafePct - newOcc) / Math.max(1, incoming);
                    const risk = computeRisk(newOcc / z.capacity, mins);

                    if (risk === "critical" && !notifiedZones.current.has(z.name)) {
                        toast.error(`CRITICAL BREACH IMMINENT: ${z.name}`, {
                            description: `Deploy emergency protocols immediately. ETA: ${mins.toFixed(1)}m.`,
                            duration: 5000,
                        });
                        notifiedZones.current.add(z.name);
                    } else if (risk === "safe") {
                        notifiedZones.current.delete(z.name);
                    }

                    return { ...z, occupancy: Math.round(newOcc), minutesToUnsafe: Number(mins.toFixed(1)), risk, actions: getContextActions(z.type, risk) };
                }));

                return updatedSeries;
            });
        }, TICK_MS);
        return () => clearInterval(interval);
    }, [user, isHighFlowMode]);

    const filteredZones = useMemo(() =>
        zones.filter(z => z.name.toLowerCase().includes(search.toLowerCase())),
        [zones, search]);

    if (!user) return <LoginPage onLogin={setUser} />;

    return (
        <div className="flex h-screen bg-slate-50 text-slate-900 font-sans selection:bg-slate-900 selection:text-white overflow-hidden">
            <Toaster position="top-right" richColors />

            {/* Sidebar */}
            <aside className="w-64 bg-slate-900 text-white flex flex-col p-6 shrink-0 z-50 shadow-2xl">
                <div className="flex items-center gap-3 mb-10 px-2 cursor-pointer" onClick={() => handleNavigate("dashboard")}>
                    <div className="h-7 w-7 bg-white text-slate-900 flex items-center justify-center font-bold rounded-md">C</div>
                    <span className="font-bold tracking-tight">CrowdSafe</span>
                </div>

                <nav className="flex-1 space-y-1">
                    <div onClick={() => handleNavigate("dashboard")} className={`nav-item ${activeView === "dashboard" ? "active" : "text-slate-400"}`}>Dashboard</div>
                    <div onClick={() => handleNavigate("heatmap")} className={`nav-item ${activeView === "heatmap" ? "active" : "text-slate-400"}`}>Tactical Map</div>
                    <div onClick={() => handleNavigate("logistics")} className={`nav-item ${activeView === "logistics" ? "active" : "text-slate-400"}`}>Logistics</div>
                    <div onClick={() => handleNavigate("sectors")} className={`nav-item ${activeView === "sectors" ? "active" : "text-slate-400"}`}>Sectors</div>
                    <div onClick={() => handleNavigate("analytics")} className={`nav-item ${activeView === "analytics" ? "active" : "text-slate-400"}`}>Analytics</div>
                    <div onClick={() => handleNavigate("settings")} className={`nav-item ${activeView === "settings" ? "active" : "text-slate-400"}`}>Settings</div>
                </nav>

                <div className="pt-6 border-t border-slate-800 px-2 text-[10px] font-black text-slate-500 uppercase">
                    Simulation Core v4.2
                </div>
            </aside>

            {/* Main Content Area */}
            <main className="flex-1 flex flex-col overflow-hidden">
                <header className="px-8 py-6 flex justify-between items-center bg-white border-b border-slate-200 sticky top-0 z-40">
                    <div className="flex items-center gap-8">
                        <div>
                            <h1 className="text-xl font-bold text-slate-900 capitalize italic tracking-tight">{activeView}</h1>
                            <p className="text-xs text-slate-500 font-medium tracking-wide">Predictive Intelligence Feed</p>
                        </div>
                        <div className="flex items-center gap-3 bg-slate-50 p-2 rounded-lg border border-slate-200">
                            <span className={`text-[9px] font-black uppercase ${isHighFlowMode ? 'text-red-500' : 'text-slate-400'}`}>
                                {isHighFlowMode ? 'SURGE STATE' : 'NOMINAL'}
                            </span>
                            <button
                                onClick={() => setIsHighFlowMode(!isHighFlowMode)}
                                className={`px-4 py-1.5 rounded-md text-[9px] font-black uppercase transition-all ${isHighFlowMode ? 'bg-red-500 text-white shadow-lg shadow-red-200' : 'bg-slate-200 text-slate-700 hover:bg-slate-300'}`}
                            >
                                {isHighFlowMode ? 'RESTORE NORMALCY' : 'TRIGGER SURGE'}
                            </button>
                        </div>
                    </div>

                    <div className="flex items-center gap-4">
                        <input
                            type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search sectors..."
                            className="w-64 bg-slate-50 border border-slate-200 rounded-lg py-2 px-4 text-xs font-medium focus:ring-1 focus:ring-slate-900 outline-none"
                        />
                        <div className="h-px w-6 bg-slate-200 rotate-90" />
                        <div className="flex items-center gap-3 pr-2">
                            <div className="text-right">
                                <p className="text-sm font-bold tracking-tight">{user.name}</p>
                                <p className="text-[10px] text-slate-500 font-black uppercase tracking-tighter italic">Mission Lead</p>
                            </div>
                            <img src={user.picture} className="h-9 w-9 rounded-full border border-slate-200 shadow-sm" />
                        </div>
                    </div>
                </header>

                <div className="p-8 flex-1 overflow-y-auto">
                    <AnimatePresence>
                        {isHighFlowMode && (
                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="mb-8 overflow-hidden">
                                <div className="bg-red-600 text-white p-5 rounded-xl flex items-center justify-between shadow-xl shadow-red-200/50">
                                    <div className="flex items-center gap-4">
                                        <div className="animate-pulse bg-white p-2 rounded-full text-red-600 font-black text-xs">!</div>
                                        <div>
                                            <p className="text-xs font-black uppercase tracking-widest leading-none mb-1">Inflow Surge Detected</p>
                                            <p className="text-sm font-bold opacity-90">Simulating acute density buildup at Nyayo perimeter.</p>
                                        </div>
                                    </div>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>

                    {/* ROUTING VIEWS */}
                    {activeView === "dashboard" && (
                        <div className="space-y-8">
                            <div className="grid grid-cols-4 gap-6">
                                <div className="data-card"><p className="label-sm">Entry Rate</p><h3 className={`value-lg ${isHighFlowMode ? 'text-red-500' : ''}`}>{rateSeries[rateSeries.length - 1].rate}</h3></div>
                                <div className="data-card"><p className="label-sm">Active Load</p><h3 className="value-lg">{zones.reduce((s, z) => s + z.occupancy, 0).toLocaleString()}</h3></div>
                                <div className="data-card"><p className="label-sm">Breach Alerts</p><h3 className={`value-lg ${zones.some(z => z.risk === 'critical') ? 'text-red-500' : ''}`}>{zones.filter(z => z.risk === 'critical').length}</h3></div>
                                <div className="data-card"><p className="label-sm">Accuracy</p><h3 className="value-lg text-emerald-600">98.4%</h3></div>
                            </div>
                            <div className="grid grid-cols-3 gap-6">
                                <div className="col-span-2 data-card h-[400px]">
                                    <h3 className="font-black text-xs uppercase italic text-slate-400 mb-6">Inflow Velocity</h3>
                                    <ResponsiveContainer><AreaChart data={rateSeries}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" /><XAxis dataKey="t" hide /><YAxis hide /><Tooltip /><Area type="monotone" dataKey="rate" stroke={isHighFlowMode ? "#dc2626" : "#0f172a"} fill={isHighFlowMode ? "#dc2626" : "#0f172a"} fillOpacity={0.03} strokeWidth={3} /></AreaChart></ResponsiveContainer>
                                </div>
                                <div className="data-card overflow-y-auto">
                                    <h3 className="font-black text-xs uppercase italic text-slate-400 mb-6">Zone Load</h3>
                                    <div className="space-y-4">
                                        {zones.sort((a, b) => b.occupancy - a.occupancy).map(z => (
                                            <div key={z.name} className="flex justify-between items-center">
                                                <span className="text-sm font-bold uppercase tracking-tight">{z.name}</span>
                                                <span className={`text-sm font-black tabular-nums ${z.risk === 'critical' ? 'text-red-600' : ''}`}>{z.occupancy}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {activeView === "heatmap" && <HeatmapView zones={zones} />}

                    {activeView === "logistics" && (
                        <div className="grid grid-cols-2 gap-8 h-full">
                            <div className="data-card flex flex-col pt-0">
                                <h3 className="font-black text-xs uppercase italic text-slate-400 py-6 sticky top-0 bg-white z-10">Protocols</h3>
                                <div className="space-y-4 overflow-y-auto pb-4">
                                    {zones.map(z => (
                                        <div key={z.name} className={`p-5 rounded-2xl border-l-4 ${z.risk === 'critical' ? 'border-red-600 bg-red-50/20' : 'border-slate-100 bg-white'} flex justify-between items-center shadow-sm`}>
                                            <p className="font-black text-sm uppercase italic tracking-tighter">{z.name}</p>
                                            <div className="flex gap-2">{z.actions.map(a => <span key={a} className={`text-[8px] font-black px-2 py-1 rounded-md uppercase ${z.risk === 'critical' ? 'bg-red-600 text-white' : 'bg-slate-100 text-slate-500'}`}>{a}</span>)}</div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                            <div className={`data-card transition-all duration-700 ${isHighFlowMode ? 'bg-red-600' : 'bg-slate-900'} text-white p-10 flex flex-col justify-between shadow-2xl`}>
                                <div className="space-y-8">
                                    <p className="text-[9px] font-black uppercase tracking-[0.4em] opacity-40">Tactical AI Engine</p>
                                    <p className="text-lg font-black italic uppercase leading-relaxed tracking-tighter shadow-sm">
                                        {isHighFlowMode ? "CRITICAL: SURGE DETECTED AT NYAYO GATES. REDIRECT ALL FLOW-B TO NORTHERN BYPASS. ACTIVATE SECONDARY BARRIERS IN SECTOR 2." : "CORE STATUS: STABLE. LOAD VARIANCE WITHIN NOMINAL BOUNDS. MONITORING VIP ACCESS CHANNELS."}
                                    </p>
                                </div>
                                <button className="w-full bg-white text-slate-900 font-black py-4 rounded-2xl uppercase tracking-[0.2em] text-[10px] shadow-xl hover:scale-[1.01] active:scale-95 transition-all">Broadcast Emergency Alert</button>
                            </div>
                        </div>
                    )}

                    {activeView === "sectors" && (
                        <div className="grid grid-cols-3 gap-6">
                            {filteredZones.map(z => (
                                <div key={z.name} className={`data-card transition-all ${z.risk === 'critical' ? 'border-b-8 border-red-600 bg-red-50/20 shadow-xl shadow-red-100' : 'border-b-4 border-slate-100'}`}>
                                    <div className="flex justify-between items-start mb-6">
                                        <h4 className="font-black text-lg uppercase italic tracking-tighter">{z.name}</h4>
                                        <span className={`text-[8px] font-black px-2 py-1 rounded uppercase ${z.risk === 'critical' ? 'bg-red-600 text-white' : 'bg-slate-100'}`}>{z.risk}</span>
                                    </div>
                                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden mb-8"><motion.div animate={{ width: `${(z.occupancy / z.capacity) * 100}%` }} className={`h-full ${z.risk === 'critical' ? 'bg-red-600' : 'bg-slate-900'}`} /></div>
                                    <div className={`p-6 rounded-2xl flex flex-col gap-1 ${z.risk === 'critical' ? 'bg-red-600 text-white shadow-xl' : 'bg-slate-50'}`}>
                                        <p className="text-[8px] font-black uppercase opacity-40">Time to Breach</p>
                                        <p className="text-3xl font-black italic tracking-tighter tabular-nums">{z.minutesToUnsafe}<span className="text-xs ml-1 uppercase">min</span></p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {activeView === "analytics" && (
                        <div className="data-card h-[500px] flex flex-col p-10">
                            <h3 className="font-black text-2xl uppercase italic tracking-tighter mb-10">Load Topology</h3>
                            <ResponsiveContainer><BarChart data={zones} margin={{ bottom: 20 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" /><XAxis dataKey="name" fontStyle="italic" fontWeight="900" fontSize={10} axisLine={false} tickLine={false} /><YAxis hide /><Tooltip /><Bar dataKey="occupancy" radius={[6, 6, 0, 0]} barSize={50}>{zones.map((z, i) => <Cell key={i} fill={z.risk === 'critical' ? '#dc2626' : '#0f172a'} />)}</Bar></BarChart></ResponsiveContainer>
                        </div>
                    )}

                    {activeView === "settings" && (
                        <div className="max-w-xl mx-auto pt-10 space-y-8">
                            <div className="data-card p-10 space-y-10">
                                <div className="border-b border-slate-100 pb-8"><h3 className="font-black text-2xl uppercase italic tracking-tighter">Engine Config</h3><p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-2">v4.2.0-PRO</p></div>
                                <div className="space-y-6">
                                    <div className="flex justify-between items-center text-sm"><span className="font-bold opacity-60 uppercase">Simulation Tick</span><span className="font-black italic">{TICK_MS}ms</span></div>
                                    <div className="flex justify-between items-center text-sm"><span className="font-bold opacity-60 uppercase">Critical Threshold</span><span className="font-black italic">85%</span></div>
                                    <div className="flex justify-between items-center text-sm font-black uppercase text-emerald-600 italic">Predictive Logic Alpha v1</div>
                                </div>
                            </div>
                            <button className="w-full bg-red-600 text-white font-black py-6 rounded-2xl uppercase tracking-[0.3em] shadow-2xl hover:bg-red-700 transition-all flex items-center justify-center gap-4 hover:scale-[1.01] active:scale-95"><div className="h-2 w-2 bg-white rounded-full animate-ping" />Immediate System Halt</button>
                        </div>
                    )}
                </div>
            </main>
        </div>
    );
}

export default function App() {
    return (
        <BrowserRouter>
            <Routes>
                <Route path="/" element={<MainApp />} />
                <Route path="/heatmap" element={<MainApp />} />
                <Route path="/logistics" element={<MainApp />} />
                <Route path="/sectors" element={<MainApp />} />
                <Route path="/analytics" element={<MainApp />} />
                <Route path="/settings" element={<MainApp />} />
            </Routes>
        </BrowserRouter>
    );
}
