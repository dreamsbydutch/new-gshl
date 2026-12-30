"""Fit selective production residuals from completed seasons only."""

import json, sys
from pathlib import Path
import numpy as np
from sklearn.linear_model import Ridge
from sklearn.preprocessing import StandardScaler
from war23_hybrid import checkpoint_inputs, update


def export(w, output):
    folder = w / "hybrid-fits"
    a = checkpoint_inputs(w / "war23-daily", folder, [50, 75])
    replay = update(a)
    prior = json.loads((folder / "prior-2027.json").read_bytes())
    assert prior["calibration"]["seasonStartYear"] == 2026
    rows = {
        str(t["id"]): t["hybrid"] - t["live"] for t in prior["rows"] if t["pos"] == "G"
    }
    fits = {}
    for (pct, pos), t in a[a.pos != "D"].groupby(["pct", "pos"]):
        fields = (
            "signal exposure weight".split()
            + (
                "high low quality rebounds second"
                if pos == "G"
                else "shots_rate ixg_rate finish_rate assist_rate net_rate pp_rate pk_rate pen_rate"
            ).split()
        )
        for y in range(2024, 2028):
            tr = t[t.year < y]
            scale = StandardScaler().fit(tr[fields])
            weights = tr.minutes.clip(upper=1500)
            reg = Ridge(alpha=len(tr), fit_intercept=False).fit(
                scale.transform(tr[fields]),
                tr.actual - tr.adjusted_prior,
                sample_weight=weights / weights.mean(),
            )
            coef = reg.coef_ / scale.scale_
            bias = -scale.mean_ @ coef
            if y < 2027:
                te = t[t.year == y]
                np.testing.assert_allclose(
                    te.adjusted_prior + te[fields] @ coef + bias,
                    replay.loc[te.index, "combined"],
                    rtol=0,
                    atol=1e-12,
                )
            else:
                fits[f"{pos}{pct}"] = dict(bias=bias, weights=dict(zip(fields, coef)))
    output.write_text(
        json.dumps(dict(fits=fits, goalies=rows), allow_nan=False, indent=2) + "\n"
    )


if __name__ == "__main__":
    export(*map(Path, sys.argv[1:]))
