# Heat and airflow in the example house, from the governing PDEs, on a 3D grid (Boussinesq fluid):
#
#   momentum      du/dt + (u.grad)u = -grad(p)/rho + nu lap(u) + g beta (T - Tref) j     (Navier-Stokes, buoyancy)
#   continuity    div(u) = s     s > 0 at a register or head, s < 0 at a return, 0 elsewhere (air is not squeezed)
#   energy        dT/dt + div(u T) = alpha lap(T) + s+ T_supply + s- T + q/(rho c)      (advection-diffusion,
#                 in conservative form: the heat crossing each face is counted once, so the heat budget closes)
#   walls         -k dT/dn = U (T - T_out)                                              (Newton cooling, Robin BC)
#
# The grid is staggered (a "MAC" grid): temperature and pressure at cell centres, each velocity component on the
# cell faces it crosses. Then div(u) of a cell is just its net outflow through its six faces, the gradient is
# taken across each face, and the pressure step makes div(u) = s exactly - the divergence theorem, cell by cell.
# Each step (Chorin's projection method, as in "stable fluids"):
#   1. heat: upwind finite volumes, flux u*T through each face, supply air added at its temperature
#   2. buoyancy: warm air is pushed up by g*beta*(T - mean T)
#   3. momentum advection: semi-Lagrangian, follow the velocity field backwards and interpolate
#   4. diffusion: explicit Laplacian; heat lost through the outside walls, ceiling and floor; baseboard heat
#   5. projection: solve the Poisson equation lap(p) = (div(u) - s)/dt (sparse LU, walls are Neumann), then
#      u -= dt grad(p) on every open face
#   6. thermostats: hysteresis on/off around the set point, which switches the registers and heat sources
# A register is a cell whose only open faces point the way its air goes, so the air leaves in that direction.
#
#   python sim_hvac.py <central-air|heat-pump|splits|boiler> <out-folder> [--minutes 20] [--outdoor -5] [--start 12] [--frame-s 20]
#   (the VR Portal's detailed models: python models/hvac-detailed/sim_hvac.py <system> models/hvac-detailed/<system> --frame-s 40)
#                      [--setpoint 21] [--thermostat x,y,z]   (thermostat position in metres, ducted systems; default the hall)
# Writes sim.json (grid, frames, room temperatures, thermostat state), sim-T.bin (temperature every 20 s as
# bytes: 0..250 = 0..50 C, 255 = solid) and sim-U.bin (the airflow while the system runs, float32 x,y,z per cell).
#
# Simplifications (it is a teaching model, not an engineering one): a 20 cm grid; eddy viscosity and diffusivity
# stand in for turbulence; the ducts are taken to be above the ceiling; only the air holds heat (no walls or
# furniture), so rooms warm faster than a real house would; the house and equipment are the made-up example.
import sys, json, os
import numpy as np
from scipy.ndimage import map_coordinates
import scipy.sparse as sp
from scipy.sparse.linalg import splu

SYS, OUT = sys.argv[1], sys.argv[2]
opt = lambda k, d: float(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else d
MINUTES = opt("--minutes", 20.0)
FRAME_S = opt("--frame-s", 20.0)                   # seconds between the temperature frames written out

DX, DT = 0.2, 0.25                                 # m, s
X0, Y0, Z0 = -4.5, 0.0, -3.5                       # the inside of the house: 9 x 2.4 x 7 m (viewer axes, y up)
NX, NY, NZ = 45, 12, 35
NU, ALPHA = 0.004, 0.004                           # eddy viscosity and diffusivity, m2/s
G, BETA, RHOC = 9.81, 1 / 300, 1200.0              # gravity, expansion of air (1/K), rho*c of air (J/m3K)
T_OUT, T_START = opt("--outdoor", -5.0), opt("--start", 12.0)  # outdoors, house at the start (C)
SET, BAND = opt("--setpoint", 21.0), 0.5          # thermostat set point and band
TSTAT = [float(v) for v in sys.argv[sys.argv.index("--thermostat") + 1].split(",")] if "--thermostat" in sys.argv else None  # x,y,z m
U_WALL, U_CEIL, U_FLOOR = 0.45, 0.25, 0.30         # W/m2K
SHAPE = (NX, NY, NZ)

xs = X0 + (np.arange(NX) + 0.5) * DX; ys = Y0 + (np.arange(NY) + 0.5) * DX; zs = Z0 + (np.arange(NZ) + 0.5) * DX
X, Yc, Z = np.meshgrid(xs, ys, zs, indexing="ij")


def cells(x0, x1, y0, y1, z0, z1):  # every cell that overlaps the box (metres)
    h = DX / 2
    return (X + h > x0) & (X - h < x1) & (Yc + h > y0) & (Yc - h < y1) & (Z + h > z0) & (Z - h < z1)


def at(x, y, z): return (int((x - X0) / DX), int((y - Y0) / DX), int((z - Z0) / DX))


# ---- the house: inside walls (with doors from the hall) and the equipment that takes up room ----
BX, HEADS = [-2.6, -1.1, 0.4, 1.9, 3.2], [-2.6, -0.6, 1.4, 3.2]
S = np.zeros(SHAPE, bool)
for x in [-1.85, -0.35, 1.15, 2.55]: S |= cells(x - 0.045, x + 0.045, 0, 2.4, -3.5, 1.1)
S |= cells(-2.75, 4.35, 0, 2.4, 1.055, 1.145)
for x in BX[1:]: S &= ~cells(x - 0.4, x + 0.4, 0, 2.0, 1.0, 1.2)       # a door into each room from the hall
ROOMS = [("Room 1", cells(-4.5, -1.9, 0, 2.4, -3.5, 1.05)), ("Room 2", cells(-1.8, -0.4, 0, 2.4, -3.5, 1.05)),
         ("Room 3", cells(-0.3, 1.1, 0, 2.4, -3.5, 1.05)), ("Room 4", cells(1.2, 2.5, 0, 2.4, -3.5, 1.05)),
         ("Room 5", cells(2.6, 4.5, 0, 2.4, -3.5, 1.05)), ("Hall", cells(-2.7, 4.5, 0, 2.4, 1.2, 3.5))]

# registers (air in): (cells, direction, m3/s, supply temperature, zone); returns (air out): (cells, direction, m3/s, zone)
INL, OUTL, HEAT, ZONES = [], [], [], []


def ducted(t_supply, label):
    S[...] |= cells(-3.88, -3.32, 0, 2.0, 2.03, 2.77)                   # the furnace / air handler and plenum
    q = 0.052                                                            # 110 CFM a register
    for x in BX: INL.append((cells(x - 0.15, x + 0.15, 2.2, 2.4, -1.45, -1.31), (0, -1, 0), q, t_supply, 0))
    OUTL.append((cells(-1.15, -0.65, 2.2, 2.4, 2.75, 3.25), (0, 1, 0), q * len(BX), 0))
    ZONES.append({"name": label, "sensor": at(*(TSTAT or (0.3, 1.5, 2.5)))})


if SYS == "central-air": ducted(45.0, "Furnace")
elif SYS == "heat-pump": ducted(35.0, "Heat pump")
elif SYS == "splits":
    for n, x in enumerate(HEADS):
        S[...] |= cells(x - 0.41, x + 0.41, 1.9, 2.2, -3.5, -3.235)       # the head on the wall
        q = 0.11                                                         # about 230 CFM
        INL.append((cells(x - 0.4, x + 0.4, 1.8, 1.95, -3.2, -3.05), (0, -0.45, 1), q, 38.0, n))
        OUTL.append((cells(x - 0.4, x + 0.4, 2.25, 2.4, -3.5, -3.25), (0, 0, -1), q, n))  # room air drawn back over the top
        ZONES.append({"name": "Head %d" % (n + 1), "sensor": at(x + 0.7, 1.4, -3.2)})
elif SYS == "boiler":
    for x in BX: HEAT.append((cells(x - 0.55, x + 0.55, 0, 0.2, -3.5, -3.3), 550.0, 0))  # baseboards, 550 W each
    S[...] |= cells(-3.96, -3.44, 0, 0.8, 2.29, 2.91) | cells(-0.36, 0.16, 0.85, 1.45, 2.6, 3.2)  # boiler, coil cabinet
    for x in (1.5, 3.2): INL.append((cells(x - 0.15, x + 0.15, 2.2, 2.4, 2.8, 2.95), (0, -1, 0), 0.12, 40.0, 1))
    OUTL.append((cells(-0.36, 0.16, 0.85, 1.45, 2.4, 2.6), (0, 0, 1), 0.24, 1))
    ZONES += [{"name": "Zone 1 baseboards", "sensor": at(0.4, 1.5, -1.5)}, {"name": "Zone 2 coil", "sensor": at(0.3, 1.5, 2.5)}]
else: sys.exit("system is central-air, heat-pump, splits or boiler")
for m, *_ in INL + OUTL: S &= ~m
for m, *_ in HEAT: S &= ~m
F = ~S


# ---- faces: OPEN[c] is True where air may cross that face; face i of axis c lies between cells i-1 and i ----
def face_shape(c): s = list(SHAPE); s[c] += 1; return tuple(s)


def lo(a, c): return np.take(a, range(0, a.shape[c] - 1), axis=c)   # the cell or face on the low side
def hi(a, c): return np.take(a, range(1, a.shape[c]), axis=c)       # ... on the high side


def pad(a, c):  # a cell array put on the faces of axis c: interior faces get (low, high) pairs
    z = [(0, 0)] * 3; z[c] = (1, 1); return np.pad(a, z)


OPEN = []
for c in range(3):
    f = np.pad(F, [(1, 1) if k == c else (0, 0) for k in range(3)])
    OPEN.append(lo(f, c) & hi(f, c))
# a register's or return's cells keep only the faces its air goes through
for (m, d, *_), sign in [(e, 1) for e in INL] + [(e, -1) for e in OUTL]:
    for c in range(3):
        mc = pad(m, c)
        k = sign * d[c]                                       # the side of the cell its air goes through
        low_face, high_face = hi(mc, c), lo(mc, c)            # a register cell's low faces, and its high faces
        if k <= 0.3: OPEN[c] &= ~high_face                    # air does not cross the high face...
        if k >= -0.3: OPEN[c] &= ~low_face                    # ... nor the low face, unless it is going that way
        OPEN[c] |= low_face & high_face                       # but within one register the air moves freely
def close_faces():  # a face can only be open between two air cells
    for c in range(3):
        f = np.pad(F, [(1, 1) if k == c else (0, 0) for k in range(3)])
        OPEN[c] &= lo(f, c) & hi(f, c)


close_faces()
# air sealed off from the rest of the house (a pocket behind equipment, say) has no pressure to push against:
# find the cells joined through open faces, keep the largest body of air and count the rest as solid
from scipy.sparse.csgraph import connected_components
_idx = -np.ones(SHAPE, int); _idx[F] = np.arange(F.sum()); _r, _c = [], []
for c in range(3):
    ip = np.pad(_idx, [(1, 1) if k == c else (0, 0) for k in range(3)], constant_values=-1)
    _r.append(lo(ip, c)[OPEN[c]]); _c.append(hi(ip, c)[OPEN[c]])
_n, _lab = connected_components(sp.coo_matrix((np.ones(sum(map(len, _r))), (np.concatenate(_r), np.concatenate(_c))), shape=(F.sum(),) * 2), directed=False)
if _n > 1:
    keep = np.bincount(_lab).argmax(); cut = np.zeros(SHAPE, bool); cut[F] = _lab != keep
    print("sealed pockets made solid: %d cells in %d pockets" % (cut.sum(), _n - 1))
    for e in INL + OUTL:
        if (e[0] & cut).any(): sys.exit("a register or return is sealed off: check its direction")
    S |= cut; F = ~S; close_faces()

# the Laplacian over the air cells, built from the open faces (so walls and closed register sides are Neumann),
# one cell pinned (p is known only up to a constant), factored once: each step is then two triangular solves
IDX = -np.ones(SHAPE, int); IDX[F] = np.arange(F.sum()); NA = int(F.sum())
rows, cols, vals = [], [], []
for c in range(3):
    o = OPEN[c]; ip = np.pad(IDX, [(1, 1) if k == c else (0, 0) for k in range(3)], constant_values=-1)
    a, b = lo(ip, c)[o], hi(ip, c)[o]
    rows += [a, b, a, b]; cols += [b, a, a, b]; vals += [np.ones(len(a)), np.ones(len(a)), -np.ones(len(a)), -np.ones(len(a))]
A = sp.csr_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(NA, NA)).tolil()
A[0, :] = 0; A[0, 0] = 1
POISSON = splu(A.tocsc())


def div(u): return sum((hi(u[c], c) - lo(u[c], c)) for c in range(3)) / DX


# ---- cell-centred helpers for temperature: insulated at solids, Robin at the outside ----
def shift(a, ax, d): return np.take(a, np.clip(np.arange(a.shape[ax]) + d, 0, a.shape[ax] - 1), axis=ax)


DIRS = [(0, 1), (0, -1), (1, 1), (1, -1), (2, 1), (2, -1)]
WALL = {}
for ax, d in DIRS:
    edge = np.zeros_like(S); idx = [slice(None)] * 3; idx[ax] = -1 if d > 0 else 0; edge[tuple(idx)] = True
    WALL[(ax, d)] = edge | shift(S, ax, d)


def lapT(a): return (sum(np.where(WALL[k], a, shift(a, *k)) for k in DIRS) - 6 * a) / DX ** 2


UF = np.zeros(SHAPE)
UF[0] += U_WALL; UF[-1] += U_WALL; UF[:, :, 0] += U_WALL; UF[:, :, -1] += U_WALL; UF[:, 0] += U_FLOOR; UF[:, -1] += U_CEIL
UF *= F

# ---- the state ----
u = [np.zeros(face_shape(c)) for c in range(3)]
T = np.full(SHAPE, T_START)
on = [True] * len(ZONES)
OFF = [(0.5, 0, 0), (0, 0.5, 0), (0, 0, 0.5)]           # where each component's array sits, in cell-centre index units
POS = [np.stack(np.meshgrid(*[np.arange(n) - (0.5 if k == c else 0) for k, n in enumerate(face_shape(c))], indexing="ij")) for c in range(3)]
CEN = np.stack(np.meshgrid(*[np.arange(n, dtype=float) for n in SHAPE], indexing="ij"))


def samp(a, q, off): return map_coordinates(a, [q[0] + off[0], q[1] + off[1], q[2] + off[2]], order=1, mode="nearest")
def centre(u): return np.stack([(lo(u[c], c) + hi(u[c], c)) / 2 for c in range(3)])


def lap_face(a, o):  # Laplacian of one velocity component; beyond the edge the air is still (no-slip)
    out = -6 * a
    for ax in range(3):
        pa = np.pad(a, [(1, 1) if k == ax else (0, 0) for k in range(3)])
        out = out + np.take(pa, range(0, a.shape[ax]), axis=ax) + np.take(pa, range(2, a.shape[ax] + 2), axis=ax)
    return out / DX ** 2 * o


def source():  # s = div(u) wanted in each cell, 1/s: + where air is supplied, - where it is drawn away
    s = np.zeros(SHAPE)
    for m, d, q, ts, z in INL:
        if on[z]: s[m] += q / (m.sum() * DX ** 3)
    for m, d, q, z in OUTL:
        if on[z]: s[m] -= q / (m.sum() * DX ** 3)
    return s


def step():
    global u, T
    s = source(); heat_in = np.zeros(SHAPE)
    for m, d, q, ts, z in INL:
        if on[z]: heat_in[m] += q / (m.sum() * DX ** 3) * ts
    sink = np.minimum(s, 0.0)
    vmax = max(np.abs(u[c]).max() for c in range(3)); n_sub = max(1, int(np.ceil(vmax * DT / DX / 0.8)))
    for _ in range(n_sub):                                                            # heat, conservative upwind
        h = DT / n_sub; fl = 0.0
        for c in range(3):
            tp = np.pad(T, [(1, 1) if k == c else (0, 0) for k in range(3)], mode="edge")
            flux = u[c] * np.where(u[c] > 0, lo(tp, c), hi(tp, c))
            fl = fl + (hi(flux, c) - lo(flux, c)) / DX
        T = T + h * (-fl + heat_in + sink * T) * F
    tb = T - T[F].mean(); tb_face = np.pad((lo(tb, 1) + hi(tb, 1)) / 2, [(0, 0), (1, 1), (0, 0)])
    u[1] = u[1] + DT * G * BETA * tb_face * OPEN[1]                                   # buoyancy
    new = []
    for c in range(3):                                                                # advect each component
        v = [samp(u[k], POS[c], OFF[k]) for k in range(3)]
        back = [POS[c][k] - DT * v[k] / DX for k in range(3)]
        new.append(samp(u[c], back, OFF[c]) * OPEN[c])
    u = [new[c] + DT * NU * lap_face(new[c], OPEN[c]) for c in range(3)]              # viscosity
    T = T + DT * ALPHA * lapT(T) - DT * UF * (T - T_OUT) / (RHOC * DX)                 # conduction, loss outside
    for m, w, z in HEAT:
        if on[z]: T[m] += DT * w / (m.sum() * DX ** 3 * RHOC)                         # baseboards
    rhs = (DX ** 2 * (div(u) - s) / DT)[F]; rhs[0] = 0.0                               # projection
    p = np.zeros(SHAPE); p[F] = POISSON.solve(rhs)
    for c in range(3):
        pp = pad(p, c); u[c] = u[c] - DT * (hi(pp, c) - lo(pp, c)) / DX * OPEN[c]
    sm = sum(np.where(shift(F, *k), shift(T, *k), 0.0) for k in DIRS)                  # solids take on the air around them
    cn = sum(shift(F, *k).astype(float) for k in DIRS); w = S & (cn > 0); T[w] = (sm / np.maximum(cn, 1))[w]


def therm():
    for n, zn in enumerate(ZONES):
        t = T[zn["sensor"]]
        if on[n] and t > SET + BAND: on[n] = False
        elif not on[n] and t < SET - BAND: on[n] = True


if __name__ == "__main__":
    steps, every = int(MINUTES * 60 / DT), int(FRAME_S / DT)
    frames, temps, states, U_SUM, U_N = [], [[] for _ in ROOMS], [], np.zeros((3,) + SHAPE), 0
    for n in range(steps + 1):
        if n % every == 0:
            q = np.clip(np.round(T * 5), 0, 250).astype(np.uint8); q[S] = 255; frames.append(q)
            for r, (_, m) in enumerate(ROOMS): temps[r].append(round(float(T[m & F].mean()), 2))
            states.append([bool(x) for x in on])
            if n % (every * 6) == 0: print("t=%4.1f min  %s  rooms %s" % (n * DT / 60, "".join("#" if x else "." for x in on), " ".join("%.1f" % t[-1] for t in temps)), flush=True)
        if n == steps: break
        therm(); step()
        if any(on) and n > steps // 4: U_SUM += centre(u); U_N += 1
    os.makedirs(OUT, exist_ok=True)
    np.stack(frames).tofile(os.path.join(OUT, "sim-T.bin"))
    (U_SUM / max(U_N, 1)).transpose(1, 2, 3, 0).astype(np.float32).tofile(os.path.join(OUT, "sim-U.bin"))  # x,y,z per cell
    meta = {"system": SYS, "grid": {"n": list(SHAPE), "origin_mm": [X0 * 1000, Y0 * 1000, Z0 * 1000], "dx_mm": DX * 1000, "order": "i*ny*nz + j*nz + k"},
            "t_scale": 0.2, "frame_s": FRAME_S, "minutes": MINUTES, "setpoint": SET, "outdoor": T_OUT, "start": T_START,
            "zones": [z["name"] for z in ZONES], "on": states, "rooms": [{"name": n, "temps": t} for (n, _), t in zip(ROOMS, temps)],
            "inlets": [[float(c) for c in np.argwhere(m).mean(0)] for m, *_ in INL], "inlet_zone": [e[-1] for e in INL]}
    json.dump(meta, open(os.path.join(OUT, "sim.json"), "w"))
    print("SIM_OK %s: %d frames, final rooms %s" % (SYS, len(frames), ", ".join("%s %.1f" % (n, t[-1]) for (n, _), t in zip(ROOMS, temps))))
