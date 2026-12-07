# Framewell

A high-fidelity prototype of a photo library and sales tracker for photographers.

All data is hard-coded sample data.

## Pages

| Page | What it does |
| --- | --- |
| `index.html` | Home with live photo count, quick links and a sales chart |
| `photos.html` | All Photos with filtering, sorting, selection, edit details, archive and delete |
| `collections.html` | Collection cards with sorting. Click one to open it (`collection.html`) |
| `archived.html` | Archived collections. Click one to open it (`archived-collection.html`) to restore or delete photos |
| `upload.html` | Add photos from your computer (browse or drag and drop), fill in details, upload |
| `sales.html` | Sales list with search and filters. Click a sale to edit or delete it |
| `add-sale.html` | Two step form to record a new sale |

## Demo Photos

Sample images are provided in the [`Example Photos/`](./Example%20Photos/) folder so you can easily test the upload feature (`upload.html`) by browsing or dragging and dropping them into the app.

## Reset to the demo data

Changes you make (editing photos, moving them between collections, archiving, deleting, uploading, recording sales) are saved in your browser's localStorage, so they carry across pages and survive a reload.

To go back to the original demo data, add `?reset` to the end of any page's address and load it, for example:

```
photos.html?reset
```

or, if you are serving the files:

```
http://localhost:8000/photos.html?reset
```

This clears both the photo library and the sales list. The `?reset` is removed from the address once it has run, so reloading afterwards will not wipe your changes again.

You can also clear it manually by clearing this site's data in your browser settings.

## Files

- `app.js`: all the page behaviour and the sample data
- `styles.css`: all the styling
