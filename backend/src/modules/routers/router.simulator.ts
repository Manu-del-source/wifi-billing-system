// Test-only RouterOS configuration emulator, not a traffic/session emulator.
// Database remains authoritative; a process restart resets these mock records.
type Row = Record<string,string>;
class SimulatedRouter {
  private rows = new Map<string,Row[]>([["/system/identity",[{name:"SIMULATED — no real network"}]],
    ["/ppp/profile",[{".id":"sim-renewal",name:"sokoni-renewal","interface-list":"sokoni-renewal",
      "use-ipv6":"no","use-mpls":"no","only-one":"yes","remote-address":"lab-renewal-pool","local-address":"10.43.0.1"}]]]);
  private nextId = 1;
  async write(command:string, args:string[]=[]):Promise<Row[]> {
    const path = command.slice(0,command.lastIndexOf("/"));
    const method = command.split("/").pop();
    const rows = this.rows.get(path) ?? [];
    this.rows.set(path,rows);
    const values = Object.fromEntries(args.filter(a=>a.startsWith("=")).map(a=>{
      const i=a.indexOf("=",1);return [a.slice(1,i),a.slice(i+1)];
    }));
    if(method==="print") return rows.filter(row=>args.filter(a=>a.startsWith("?")).every(a=>{
      const i=a.indexOf("=");return row[a.slice(1,i)]===a.slice(i+1);
    })).map(row=>({...row}));
    if(method==="add") rows.push({...values,".id":String(this.nextId++)});
    else if(method==="set"||method==="remove"){
      const index=rows.findIndex(r=>r[".id"]===values[".id"]);
      if(index<0) throw new Error("Simulated RouterOS record not found");
      if(method==="set") Object.assign(rows[index],values); else rows.splice(index,1);
    } else throw new Error("Unsupported simulator command");
    return [];
  }
}
export const simulator = new SimulatedRouter();
export const simulatedHost = "simulated-router.local";
export function isSimulatedRouter(host:string) {
  return host===simulatedHost && process.env.ROUTER_SIMULATOR==="true" && process.env.NODE_ENV!=="production";
}
