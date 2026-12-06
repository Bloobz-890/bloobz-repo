BlooBZ custom rows
==================
rows.json is a list of hand-picked rows. The app loads it (cached for 1 hour) and shows each row on Home.

Format
  {"rows":[{"id":"toprated","title":"Top Rated","shows":["Title 1","Title 2",{"t":"Title 3","p":"https://.../poster.jpg"}]}]}

- id "toprated", "movies" and "hiddengems" fill those three Home rows. Any other id adds a new row after Top Rated.
- A show is a title, or {"t": title, "p": poster link} (https only). The poster is optional.
- If the plugin's Home lists contain the show, its own card and poster are used. Otherwise the card shows just the title and searches the plugin when tapped.
- At least 3 shows per row, up to 40 shows per row, up to 12 rows.
- Where to put it: in your GitHub repo, for example bloobz-repo/rows.json. The app link is https://raw.githubusercontent.com/<account>/<repo>/<branch>/rows.json
