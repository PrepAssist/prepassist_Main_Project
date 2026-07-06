try {
    new Headers({ "Authorization": "" });
    console.log("Headers accepted empty string");
} catch(e) {
    console.log("Headers threw:", e);
}
