const assert = require("node:assert/strict");
const { deals, cinemas } = require("./deals.js");
const { filterDeals, sortDeals, defaultFilters } = require("./script.js");
const select = changes => filterDeals(deals, { ...defaultFilters(), ...changes });
assert.equal(cinemas.length, 4);
assert.equal(select({}).length, 11);
assert.equal(select({ district:"西屯區" }).length, 6);
assert.equal(select({ district:"東區", cinema:"top" }).length, 0);
assert.equal(select({ cinema:"ifg" }).length, 3);
assert.equal(select({ day:"weekday" }).length, 11);
assert.equal(select({ day:"weekend" }).length, 10);
assert.equal(select({ type:"morning" }).length, 3);
assert.equal(select({ type:"member", budget:260 })[0].cinema, "ifg");
assert.equal(select({ type:"student" }).length, 4);
assert.equal(select({ identity:"general" }).length, 7);
assert.equal(select({ budget:150 }).length, 2);
assert.equal(select({ budget:150, identity:"general", day:"weekend" }).length, 0);
assert.equal(select({ budget:150, identity:"general", day:"weekday" })[0].type, "receipt");
assert.equal(select({ budget:150, identity:"student", day:"weekend" })[0].type, "student");
assert.equal(select({ cards:["none"] }).length, 11);
assert.equal(select({ type:"credit" }).length, 0);
assert.equal(sortDeals(deals,"price-asc")[0].price, 150);
assert.equal(sortDeals(deals,"price-desc")[0].price, 340);
assert.equal(sortDeals(deals,"savings")[0].savings, 80);
for (const d of deals) {
  assert.equal(d.savings, d.original - d.price);
  assert.ok(d.source.startsWith("https://") && d.checked && d.condition && d.validity);
}
console.log("PASS: 11 offers, filters, sorting, savings and source metadata");
